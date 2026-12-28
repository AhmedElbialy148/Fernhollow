import { INTERNAL_ORG_ID, ModuleKey } from "@/lib/constants";
import { createAdminClient } from "@/lib/supabase/server";
import { createUserWithOrgMembership } from "@/lib/utils-server";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";

type UsersListParams = {
  emailSearch: string | null;
  nameSearch: string | null;
  phoneSearch: string | null;
  roleIds: string[] | null;
  orgIds: string[] | null;
  sortParam: string | null;
  page: number;
  limit: number;
  from: number;
  to: number;
};

/**
 * GET /api/users — paginated users with filters.
 * Uses admin Supabase client (bypasses RLS); gated by USER_MANAGEMENT `can_view`.
 *
 * Query: `org_ids` = comma-separated org UUIDs (filters to users with membership in any of those orgs).
 * Non-internal callers are restricted to their own org memberships (server-enforced).
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.USER_MANAGEMENT, "can_view")],
  handler: async function listUsers(request, ctx) {
  try {
    const principal = asAppPrincipal(ctx.principal);
    const isCurrentUserInternal = principal.isInternal;
    const currentUserOrgIds = principal.orgMemberships.map((m) => m.org_id);

    let p = parseUsersListParams(new URL(request.url).searchParams);
    if (!isCurrentUserInternal) {
      p = { ...p, orgIds: currentUserOrgIds };
    }

    const db = await createAdminClient();

    if (!isCurrentUserInternal && currentUserOrgIds.length === 0) {
      return NextResponse.json({
        data: [],
        total: 0,
        uniqueValues: { role_unique_values: [] },
        page: p.page,
        limit: p.limit,
        totalPages: 0,
      });
    }

    const result = await buildUsersListJson(db, p);

    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: result.status });
    }

    return NextResponse.json(result.payload, { status: 200 });
  } catch (error: unknown) {
    console.error("Error fetching users:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
  },
});

/**
 * POST /api/users — creates auth user, `public.users`, and org membership.
 * Gated by USER_MANAGEMENT `can_create`.
 */
export const POST = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.USER_MANAGEMENT, "can_create")],
  handler: async function createUser(request) {
  try {
    const body: Record<string, unknown> = await request.json();
    const email = body.email;
    const password = body.password;
    const role_id = body.role_id;
    const org_id = body.org_id;

    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }
    if (typeof role_id !== "string" || !role_id) {
      return NextResponse.json({ error: "role_id is required" }, { status: 400 });
    }

    const orgId = (typeof org_id === "string" ? org_id : null) ?? INTERNAL_ORG_ID;

    const result = await createUserWithOrgMembership({
      email,
      password,
      name: (body.name ?? null) as string | null,
      phone: (body.phone ?? null) as string | null,
      role_id,
      org_id: orgId,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.user, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating user:", error);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
  },
});

function parseUsersListParams(searchParams: URLSearchParams): UsersListParams {
  const emailSearch = searchParams.get("email_search");
  const nameSearch = searchParams.get("name_search");
  const phoneSearch = searchParams.get("phone_search");
  const roleIdsRaw = searchParams.get("role_ids");
  const roleIds = roleIdsRaw?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;

  const fromOrgIdsParam = searchParams.get("org_ids")?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
  const legacyOrgId = searchParams.get("org_id")?.trim() || null;
  const orgIds =
    fromOrgIdsParam && fromOrgIdsParam.length > 0
      ? fromOrgIdsParam
      : legacyOrgId
        ? [legacyOrgId]
        : null;

  const sortParam = searchParams.get("sort");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "10", 10)));
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  return { emailSearch, nameSearch, phoneSearch, roleIds, orgIds, sortParam, page, limit, from, to };
}

function resolveSort(sortParam: string | null) {
  const sortDir = sortParam?.toLowerCase().includes("desc") ? ("desc" as const) : ("asc" as const);
  const sortCol = sortParam?.toLowerCase().split(":")[0]?.trim() ?? "name";
  return { sortDir, sortCol };
}

async function fetchRoleUniqueValues(
  db: Awaited<ReturnType<typeof createAdminClient>>,
  orgIds: string[] | null,
) {
  const roleRowsQuery =
    orgIds && orgIds.length > 0
      ? db.from("org_members").select("role_id").in("org_id", orgIds)
      : db.from("org_members").select("role_id");

  const [{ data: allRoles }, { data: roleRows }] = await Promise.all([
    db.from("roles").select("id, name, key"),
    roleRowsQuery,
  ]);

  const roleCounts: Record<string, number> = {};
  for (const r of roleRows ?? []) {
    roleCounts[r.role_id] = (roleCounts[r.role_id] ?? 0) + 1;
  }

  return (allRoles ?? []).map((r: { id: string; name: string; key: string }) => ({
    id: r.id,
    title: r.name || r.key,
    available: roleCounts[r.id] ?? 0,
    total: roleCounts[r.id] ?? 0,
  }));
}

/**
 * Single query: embeds `org_members(orgs, roles)` so memberships come back with users.
 * When org/role filters are active, `!inner` makes PostgREST apply them as an INNER JOIN
 * before pagination — no post-fetch filtering needed.
 *
 * Role sort is applied in-memory because PostgREST cannot order parent rows by a
 * one-to-many child column; pages are small (max 100) so this is fine.
 */
async function buildUsersListJson(
  db: Awaited<ReturnType<typeof createAdminClient>>,
  p: UsersListParams,
): Promise<
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; status: number; message: string }
> {
  const { sortDir, sortCol } = resolveSort(p.sortParam);
  const hasOrgFilter = p.orgIds !== null && p.orgIds.length > 0;
  const hasRoleFilter = p.roleIds !== null && p.roleIds.length > 0;
  const hasMembershipFilter = hasOrgFilter || hasRoleFilter;

  const membersEmbed = hasMembershipFilter
    ? "org_members!inner(org_id, user_id, role_id, created_at, orgs(*), roles(*))"
    : "org_members(org_id, user_id, role_id, created_at, orgs(*), roles(*))";

  let query = db
    .from("users")
    .select(`id, email, name, phone, created_at, updated_at, ${membersEmbed}`, { count: "exact" });

  if (hasMembershipFilter) {
    if (hasOrgFilter) query = query.in("org_members.org_id", p.orgIds!);
    if (hasRoleFilter) query = query.in("org_members.role_id", p.roleIds!);
  }

  if (p.emailSearch) query = query.ilike("email", `%${p.emailSearch}%`);
  if (p.nameSearch) query = query.ilike("name", `%${p.nameSearch}%`);
  if (p.phoneSearch) query = query.ilike("phone", `%${p.phoneSearch}%`);

  query = query.order(sortCol === "name" ? "name" : "created_at", { ascending: sortDir === "asc" });

  const [{ data: userRows, error: listError, count }, role_unique_values] = await Promise.all([
    query.range(p.from, p.to),
    fetchRoleUniqueValues(db, hasOrgFilter ? p.orgIds : null),
  ]);

  if (listError) {
    console.error("users list query failed", listError);
    return { ok: false, status: 500, message: "Failed to fetch users" };
  }

  let data = (userRows ?? []).map((row: any) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    created_at: row.created_at,
    updated_at: row.updated_at,
    org_memberships: (row.org_members ?? []).map((m: any) => ({
      org_id: m.org_id,
      user_id: m.user_id,
      role_id: m.role_id,
      created_at: m.created_at,
      org: m.orgs,
      role: m.roles,
    })),
  }));

  const total = count ?? 0;
  const totalPages = Math.ceil(total / p.limit);

  return {
    ok: true,
    payload: { data, total, uniqueValues: { role_unique_values }, page: p.page, limit: p.limit, totalPages },
  };
}
