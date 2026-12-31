import { randomBytes } from "crypto";
import { ModuleKey, RoleEnum } from "@/lib/constants";
import { createAdminClient } from "@/lib/supabase/server";
import { EXPORT_CSV_LIMIT, createUserWithOrgMembership, toCsv } from "@/lib/utils-server";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { readableOrgIds, requireAuth, requirePermission } from "@/shared/api/guards/rbac";

/**
 * Generate a strong random password for an org-admin account created without an
 * explicit one. Replaces the old predictable `<email-local>_fernhollow` default
 * (F-03). ~144 bits of entropy plus a fixed suffix guaranteeing Supabase's
 * character-class policy. The generated value is returned to the caller once so
 * the operator can relay it out-of-band.
 */
function generateAdminPassword(): string {
  return `${randomBytes(18).toString("base64url")}Aa1!`;
}

/**
 * GET /api/orgs
 * Non-internal callers get only the orgs they belong to.
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.USER_MANAGEMENT, "can_view")],
  handler: async function listOrgs(request, ctx) {
  try {
    const { searchParams } = new URL(request.url);
    const exportAsCsv = searchParams.get("export_as") === "csv";
    const orgType = searchParams.get("org_type");
    const search = searchParams.get("search");
    const includeAdmins = searchParams.get("includeAdmins") === "true";
    const includeMembers = searchParams.get("includeMembers") === "true";
    const totalInvested = searchParams.get("totalInvested") === "true";
    const projectsCount = searchParams.get("projectsCount") === "true";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = exportAsCsv
      ? EXPORT_CSV_LIMIT
      : Math.min(1000, Math.max(1, parseInt(searchParams.get("limit") || "10", 10)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const db = await createAdminClient();
    let query = db.from("orgs").select("*", { count: "exact" }).order("name", { ascending: true });

    const ownOrgIds = readableOrgIds(ctx.principal);
    if (ownOrgIds) {
      query = query.in("id", ownOrgIds);
    }
    if (orgType) {
      query = query.contains("org_types", [orgType]);
    }
    if (search) {
      query = query.ilike("name", `%${search}%`);
    }

    const { data: orgs, count, error } = await query.range(from, to);
    if (error) {
      return NextResponse.json({ error: "Failed to fetch orgs" }, { status: 500 });
    }

    const total = count ?? 0;
    let orgsWithCalculations = orgs ?? [];

    if (includeAdmins || includeMembers) {
      const orgIds = orgsWithCalculations.map((o: any) => o.id);
      let memQuery = db
        .from("org_members")
        .select("org_id, user_id, role_id, users(id, name, email, phone, created_at), roles(id, name, key)")
        .in("org_id", orgIds.length ? orgIds : ["00000000-0000-0000-0000-000000000000"]);
      if (includeAdmins && !includeMembers) {
        const { data: adminRole } = await db.from("roles").select("id").eq("key", RoleEnum.ADMIN).single();
        if (adminRole) memQuery = memQuery.eq("role_id", adminRole.id);
      } else if (includeMembers && !includeAdmins) {
        const { data: adminRole } = await db.from("roles").select("id").eq("key", RoleEnum.ADMIN).single();
        if (adminRole) memQuery = memQuery.neq("role_id", adminRole.id);
      }
      const { data: mems } = await memQuery;
      const memByOrg: Record<string, any[]> = {};
      for (const m of mems ?? []) {
        const oid = m.org_id;
        if (!memByOrg[oid]) memByOrg[oid] = [];
        memByOrg[oid].push({
          org_id: m.org_id,
          user_id: m.user_id,
          role_id: m.role_id,
          user: m.users,
          role: m.roles,
        });
      }
      orgsWithCalculations = orgsWithCalculations.map((org: any) => ({
        ...org,
        members: memByOrg[org.id] ?? [],
      }));
    }

    if (totalInvested || projectsCount) {
      const orgIds = orgsWithCalculations.map((o: any) => o.id);
      const { data: allocations } = await db
        .from("allocations")
        .select("investor_org_id, allocation_amount, project_id")
        .in("investor_org_id", orgIds.length ? orgIds : ["00000000-0000-0000-0000-000000000000"]);
      const byOrg: Record<string, { allocations: number[]; projectIds: Set<string> }> = {};
      for (const a of allocations ?? []) {
        const oid = a.investor_org_id;
        if (!byOrg[oid]) byOrg[oid] = { allocations: [], projectIds: new Set() };
        byOrg[oid].allocations.push(Number(a.allocation_amount));
        byOrg[oid].projectIds.add(a.project_id);
      }
      orgsWithCalculations = orgsWithCalculations.map((org: any) => {
        const d = byOrg[org.id] ?? { allocations: [], projectIds: new Set<string>() };
        return {
          ...org,
          totalInvested: totalInvested ? d.allocations.reduce((s, n) => s + n, 0) : undefined,
          projectsCount: projectsCount ? d.projectIds.size : undefined,
        };
      });
    }

    const totalPages = Math.ceil(total / limit);

    if (exportAsCsv) {
      const flatRows = orgsWithCalculations.map((org: any) => {
        const firstMember = org.members?.[0];
        return {
          id: org.id,
          name: org.name,
          created_at: org.created_at,
          updated_at: org.updated_at,
          org_types: Array.isArray(org.org_types) ? org.org_types.join(";") : "",
          totalInvested: org.totalInvested ?? "",
          projectsCount: org.projectsCount ?? "",
          admin_name: firstMember?.user?.name ?? "",
          admin_email: firstMember?.user?.email ?? "",
        };
      });
      const csv = toCsv(flatRows);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="orgs.csv"',
        },
      });
    }

    return NextResponse.json({
      data: orgsWithCalculations,
      total,
      page,
      limit,
      totalPages,
    }, { status: 200 });
  } catch (error: any) {
    console.error("Error fetching orgs:", error);
    return NextResponse.json({ error: "Failed to fetch orgs" }, { status: 500 });
  }
  },
});

/**
 * POST /api/orgs
 */
export const POST = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.USER_MANAGEMENT, "can_create")],
  handler: async function createOrg(request) {
  try {
    const body = await request.json();
    const { name: orgName, org_types, adminName, adminEmail, adminPassword, adminPhone, color_bg, color_text, note_expiration_date, investment_date } = body;

    const requestedTypes = Array.isArray(org_types) ? org_types.map((t: string) => t.toLowerCase()) : [];
    const uniqueTypes = Array.from(new Set(requestedTypes)).filter(Boolean);

    if (!orgName || uniqueTypes.length === 0) {
      return NextResponse.json({ error: "Name and org_types are required" }, { status: 400 });
    }

    const db = await createAdminClient();
    const { data: org, error: orgError } = await db
      .from("orgs")
      .insert({
        name: orgName,
        org_types: uniqueTypes,
        color_bg: color_bg ?? null,
        color_text: color_text ?? null,
        note_expiration_date: note_expiration_date || null,
        investment_date: investment_date || null,
      })
      .select()
      .single();

    if (orgError || !org) {
      return NextResponse.json({ error: orgError?.message ?? "Failed to create org" }, { status: 500 });
    }

    // When no password is supplied, generate a strong random one (not a
    // guessable default) and surface it once so the operator can relay it.
    let generatedAdminPassword: string | null = null;
    if (adminName && adminEmail) {
      const { data: adminRole } = await db.from("roles").select("id").eq("key", RoleEnum.ADMIN).single();
      if (!adminRole) {
        await db.from("orgs").delete().eq("id", org.id);
        return NextResponse.json({ error: "Admin role not found" }, { status: 500 });
      }
      if (!adminPassword) {
        generatedAdminPassword = generateAdminPassword();
      }
      const result = await createUserWithOrgMembership({
        email: adminEmail,
        password: adminPassword ?? generatedAdminPassword!,
        name: adminName ?? orgName,
        phone: adminPhone ?? null,
        role_id: adminRole.id,
        org_id: org.id,
      });
      if (!result.ok) {
        // Without its admin the org is unusable, and a second try would create a duplicate.
        await db.from("orgs").delete().eq("id", org.id);
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
    }

    return NextResponse.json(
      generatedAdminPassword ? { ...org, generatedAdminPassword } : org,
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Error creating org:", error);
    return NextResponse.json({ error: "Failed to create org" }, { status: 500 });
  }
  },
});
