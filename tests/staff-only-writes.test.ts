import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { ModuleKey } from "@/lib/constants";
import { fetchModulePermissions } from "@/lib/permissions";

const ROWS = [
  { role_id: "admin", can_view: true, can_create: true, can_edit: true, can_delete: true, app_modules: { key: "investors" } },
  { role_id: "admin", can_view: true, can_create: true, can_edit: true, can_delete: true, app_modules: { key: "user_management" } },
  { role_id: "user", can_view: true, can_create: false, can_edit: false, can_delete: false, app_modules: { key: "investors" } },
];

const db = {
  from: () => ({ select: () => ({ in: async (_: string, ids: string[]) => ({ data: ROWS.filter((r) => ids.includes(r.role_id)) }) }) }),
} as unknown as SupabaseClient;

const member = (role_id: string, type: string) => ({ role_id, org: { org_types: [type] } });
const full = { can_view: true, can_create: true, can_edit: true, can_delete: true };
const viewOnly = { can_view: true, can_create: false, can_edit: false, can_delete: false };

describe("write permissions", () => {
  it("lets an admin of the internal organization change data", async () => {
    expect((await fetchModulePermissions(db, [member("admin", "internal")]))[ModuleKey.INVESTORS]).toEqual(full);
  });

  it.each(["investor", "lender", "realtor", "contractor"])("gives an admin of a %s organization view only", async (type) => {
    const permissions = await fetchModulePermissions(db, [member("admin", type)]);
    expect(permissions).toEqual({ [ModuleKey.INVESTORS]: viewOnly, [ModuleKey.USER_MANAGEMENT]: viewOnly });
  });

  it("does not let staff borrow rights from a role they hold elsewhere", async () => {
    const permissions = await fetchModulePermissions(db, [member("user", "internal"), member("admin", "investor")]);
    expect(permissions[ModuleKey.INVESTORS]).toEqual(viewOnly);
  });
});
