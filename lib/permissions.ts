import type { SupabaseClient } from "@supabase/supabase-js";
import type { ModulePermissions } from "./types";

interface Membership {
  role_id: string;
  org: { org_types: string[] };
}

/**
 * Merge the module permissions of a user's memberships (most permissive wins).
 *
 * Only a role held in an internal org grants create, edit or delete. The same role in an
 * investor, lender, realtor or contractor org grants view only, so nobody outside the staff
 * can change data. Every route and button reads these permissions.
 */
export async function fetchModulePermissions(
  db: SupabaseClient,
  memberships: Membership[],
): Promise<ModulePermissions> {
  if (memberships.length === 0) return {};

  const { data, error } = await db
    .from("role_module_permissions")
    .select("role_id, can_view, can_create, can_edit, can_delete, app_modules(key)")
    .in("role_id", memberships.map((m) => m.role_id));

  if (error || !data) return {};

  const staffRoleIds = new Set(
    memberships.filter((m) => m.org.org_types?.includes("internal")).map((m) => m.role_id),
  );
  const permissions: ModulePermissions = {};

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const row of data as any[]) {
    const key = row.app_modules?.key;
    if (!key) continue;

    const canWrite = staffRoleIds.has(row.role_id);
    const existing = permissions[key as keyof ModulePermissions];
    permissions[key as keyof ModulePermissions] = {
      can_view: existing?.can_view || row.can_view,
      can_create: existing?.can_create || (canWrite && row.can_create),
      can_edit: existing?.can_edit || (canWrite && row.can_edit),
      can_delete: existing?.can_delete || (canWrite && row.can_delete),
    };
  }

  return permissions;
}
