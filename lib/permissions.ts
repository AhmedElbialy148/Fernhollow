import type { SupabaseClient } from "@supabase/supabase-js";
import type { ModulePermissions } from "./types";

/**
 * Fetch module permissions for a set of role IDs.
 * Merges across roles with OR semantics (most permissive wins).
 */
export async function fetchModulePermissions(
  db: SupabaseClient,
  roleIds: string[],
): Promise<ModulePermissions> {
  if (roleIds.length === 0) return {};

  const { data, error } = await db
    .from("role_module_permissions")
    .select("can_view, can_create, can_edit, can_delete, app_modules(key)")
    .in("role_id", roleIds);

  if (error || !data) return {};

  const permissions: ModulePermissions = {};

  for (const row of data as any[]) {
    const key = row.app_modules?.key;
    if (!key) continue;

    const existing = permissions[key as keyof ModulePermissions];
    permissions[key as keyof ModulePermissions] = {
      can_view: existing?.can_view || row.can_view,
      can_create: existing?.can_create || row.can_create,
      can_edit: existing?.can_edit || row.can_edit,
      can_delete: existing?.can_delete || row.can_delete,
    };
  }

  return permissions;
}
