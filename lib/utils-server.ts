import { NextRequest } from "next/server";
import { createAdminClient, createClient } from "./supabase/server";
import { capitalizeAllFirstLetters } from "./utils";
import { fetchModulePermissions } from "./permissions";
import type { ModulePermissions } from "./types";

/**
 * Get the current authenticated user's full claims object
 *
 * @returns Promise with user claims or null if not authenticated
 */
export async function getAuthUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  return data?.claims ?? null;
}

/**
 * @deprecated SECURITY (F-01): the `X_AUTH_USER` request header is attacker-
 * controllable — it carries no signature and is never compared to the verified
 * session, so trusting it allowed full authentication bypass / impersonation.
 * No longer consulted by {@link getUserData}; identity comes only from the
 * verified Supabase session. Kept as a hard `null` to avoid breaking any
 * stragglers while callers migrate to the guard pipeline.
 */
export function getAuthUserFromHeader(): null {
  return null;
}

export type GetUserDataOptions = {
  /**
   * When true, loads `role_module_permissions` for the user’s roles.
   * Default false — omit to avoid an extra DB round-trip when permissions are not needed.
   */
  includePermissions?: boolean;
};

/** User with org_memberships and optional module permissions from `role_module_permissions`. */
export type UserWithMemberships = {
  id: string;
  email: string | null;
  name: string | null;
  avatar: string | null;
  created_at: string;
  updated_at: string;
  phone: string | null;
  org_memberships: Array<{
    org_id: string;
    user_id: string;
    role_id: string;
    created_at: string;
    org: { id: string; name: string; org_types: string[] };
    role: { id: string; name: string; key: string };
  }>;
  permissions: ModulePermissions;
};

/**
 * Load the full user context (profile + org memberships + optional module
 * permissions) for an already-resolved auth user id.
 *
 * Extracted from {@link getUserData} so both the legacy request-based helper and
 * the declarative guard pipeline's auth adapter (`shared/api/adapters/app-auth`)
 * share one DB-loading path. Performs no auth resolution itself — the caller
 * must have already verified the session and obtained `userId`.
 *
 * @param userId - the verified Supabase auth user id (`sub`)
 * @param options - whether to also load merged module permissions
 * @param adminClient - optional service-role client to reuse (otherwise created)
 * @returns the user context, or null when no matching `users` row exists
 */
export async function loadUserContext(
  userId: string,
  options?: GetUserDataOptions,
  adminClient?: Awaited<ReturnType<typeof createAdminClient>>,
): Promise<UserWithMemberships | null> {
  const includePermissions = options?.includePermissions ?? false;
  const db = adminClient ?? (await createAdminClient());

  const { data: userRow, error: userError } = await db
    .from("users")
    .select("id, email, name, created_at, updated_at, phone, avatar")
    .eq("id", userId)
    .single();

  if (userError || !userRow) return null;

  const { data: memberships, error: memError } = await db
    .from("org_members")
    .select(
      "org_id, user_id, role_id, created_at, orgs(id, name, org_types), roles(id, name, key)",
    )
    .eq("user_id", userId);

  if (memError) return null;

  const org_memberships = (memberships ?? []).map((m: any) => ({
    org_id: m.org_id,
    user_id: m.user_id,
    role_id: m.role_id,
    created_at: m.created_at,
    org: m.orgs ?? { id: "", name: "", org_types: [] },
    role: m.roles ?? { id: "", name: "", key: "" },
  }));

  let permissions: ModulePermissions = {};
  if (includePermissions) {
    permissions = await fetchModulePermissions(db, org_memberships);
  }

  return {
    ...userRow,
    org_memberships,
    permissions,
  };
}

/**
 * Get user data from the database using Supabase
 * This function should be used in server-side contexts (API routes, middleware)
 * Automatically uses getClaims if no authUserId or email is provided
 */
export async function getUserData(
  request: NextRequest,
  options?: GetUserDataOptions,
): Promise<UserWithMemberships | null> {
  const includePermissions = options?.includePermissions ?? false;
  try {
    const supabase = await createClient();
    // Identity comes ONLY from the verified session (getClaims validates the
    // JWT). The previous X_AUTH_USER header fast-path was an auth bypass (F-01).
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims) return null;

    const authUserId = claims.sub as string;
    return await loadUserContext(authUserId, { includePermissions });
  } catch (error) {
    console.error("Error getting user data:", error);
    return null;
  }
}

/**
 * Get the current authenticated user's ID from Supabase auth
 * Returns the UUID from auth.users.id (stored in the 'sub' claim)
 *
 * @returns Promise<string | null> - The user ID (UUID) or null if not authenticated
 */
export async function getUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  return data?.claims?.sub ?? null;
}

/////////////////////////////////////////////////////////////////////////////////
//////////////////////// Create User with Org Membership ////////////////////////
/** The form Supabase Auth stores, and the one the password-reset lookup searches for. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type CreateUserWithMembershipParams = {
  email: string;
  password: string;
  name?: string | null;
  phone?: string | null;
  role_id: string;
  org_id: string;
};

export type CreateUserWithMembershipResult =
  | { ok: true; user: UserWithMemberships }
  | { ok: false; error: string; status: number };

/**
 * Create a user in Supabase Auth, public.users, and org_members.
 * Use from API routes (e.g. POST /api/users, POST /api/orgs) to avoid duplicating logic.
 *
 * `adminClient` lets non-Next.js callers (CLI scripts) inject a service-role client
 * built without `next/headers`. Defaults to `createAdminClient()` for API-route callers.
 */
export async function createUserWithOrgMembership(
  params: CreateUserWithMembershipParams,
  adminClient?: Awaited<ReturnType<typeof createAdminClient>>,
): Promise<CreateUserWithMembershipResult> {
  const { password, name, phone, role_id, org_id } = params;
  const email = normalizeEmail(params.email);

  const db = adminClient ?? (await createAdminClient());
  const { data: existingUser } = await db
    .from("users")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existingUser) {
    return { ok: false, error: "User already exists", status: 409 };
  }

  const supabase = adminClient ?? (await createAdminClient());
  const { data: authData, error: authError } =
    await supabase.auth.admin.createUser({
      email,
      password,
      user_metadata: { name },
      email_confirm: true,
    });

  if (authError) {
    return { ok: false, error: authError.message, status: 400 };
  }

  const userId = authData.user.id;

  /** Removes the half-made account, so the same email can be used again. */
  const undo = async () => {
    await db.from("users").delete().eq("id", userId);
    const { error } = await supabase.auth.admin.deleteUser(userId);
    if (error) console.error("Could not remove half-created user:", userId, error.message);
  };

  const { error: insertUserError } = await db.from("users").insert({
    id: userId,
    email,
    name: name ?? null,
    phone: phone ?? null,
  });
  if (insertUserError) {
    await undo();
    return { ok: false, error: insertUserError.message, status: 400 };
  }

  const { error: insertMemError } = await db.from("org_members").insert({
    org_id,
    user_id: userId,
    role_id,
  });
  if (insertMemError) {
    await undo();
    return { ok: false, error: insertMemError.message, status: 400 };
  }

  const { data: userRow, error: userFetchError } = await db
    .from("users")
    .select("id, email, name, created_at, updated_at, phone, avatar")
    .eq("id", userId)
    .single();
  if (userFetchError || !userRow) {
    return {
      ok: true,
      user: {
        id: userId,
        email,
        name: name ?? null,
        avatar: null,
        phone: phone ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        org_memberships: [],
        permissions: {},
      },
    };
  }
  const { data: memberships } = await db
    .from("org_members")
    .select(
      "org_id, user_id, role_id, created_at, orgs(id, name, org_types), roles(id, name, key)",
    )
    .eq("user_id", userId);
  const org_memberships = (memberships ?? []).map((m: any) => ({
    org_id: m.org_id,
    user_id: m.user_id,
    role_id: m.role_id,
    created_at: m.created_at,
    org: m.orgs ?? { id: "", name: "", org_types: [] },
    role: m.roles ?? { id: "", name: "", key: "" },
  }));
  const permissions = await fetchModulePermissions(db, org_memberships);
  const user: UserWithMemberships = {
    ...userRow,
    avatar: userRow.avatar ?? null,
    org_memberships,
    permissions,
  };
  return { ok: true, user };
}

export const EXPORT_CSV_LIMIT = 10000;

/**
 * Serialize an array of objects to CSV.
 * @param data - Array of row objects
 * @param columnOrder - Optional list of column keys in desired order (e.g. ['company', 'investor', 'property', 'email']).
 *   Only keys present in the data are included. Any keys in data not in columnOrder are appended at the end.
 * @param excludedColumns - Optional list of column keys to omit from the output (e.g. ['id']).
 */
export function toCsv(
  data: Record<string, unknown>[],
  columnOrder?: string[],
  excludedColumns?: string[],
): string {
  if (data.length === 0) return "";
  const first = data[0] as Record<string, unknown>;
  let keys = columnOrder
    ? [
        ...columnOrder.filter((k) => k in first),
        ...Object.keys(first).filter((k) => !columnOrder.includes(k)),
      ]
    : Object.keys(first);
  if (excludedColumns?.length) {
    const excludeSet = new Set(excludedColumns);
    keys = keys.filter((k) => !excludeSet.has(k));
  }
  const header = keys
    .map((k) =>
      escapeCsvCell(capitalizeAllFirstLetters(k.replace(/_/g, " "))),
    )
    .join(",");
  const rows = data.map((row) =>
    keys.map((k) => escapeCsvCell((row as Record<string, unknown>)[k])).join(","),
  );
  return [header, ...rows].join("\r\n");
}
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  // Spreadsheets run text that starts like a formula. Plain numbers and phone numbers are safe.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().,-]+$/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
