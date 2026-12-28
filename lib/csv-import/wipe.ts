import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CSV_IMPORT_PRESERVED_ORG_ID,
  CSV_IMPORT_PRESERVED_USER_IDS,
} from "./constants";
import { isTransientError, retryQuery } from "./retry";

const PRESERVED_USERS = [...CSV_IMPORT_PRESERVED_USER_IDS];
const PRESERVED_ORG_ID = CSV_IMPORT_PRESERVED_ORG_ID;

/** Sentinel UUID so `neq('id', …)` matches every real row (PostgREST requires a filter on delete). */
const NIL_UUID = "00000000-0000-0000-0000-000000000000";

function throwIfError(table: string, error: { message: string } | null): void {
  if (error) throw new Error(`${table}: ${error.message}`);
}

/**
 * Deletes application data in FK-safe order, then removes non-preserved auth users
 * (trigger removes matching public.users), then deletes orphan public.users rows.
 */
export async function wipeDatabaseForCsvImport(
  supabase: SupabaseClient,
): Promise<{ authUsersRemoved: number; orphansRemoved: number }> {
  /** Delete every row of `table` (minus preserved ids), retrying transient network failures. */
  async function wipeTable(
    table: string,
    run: () => PromiseLike<{ error: { message: string } | null }>,
  ): Promise<void> {
    const { error } = await retryQuery(`${table}.delete`, run, (m) =>
      console.warn(`[csv-import] ${m}`),
    );
    throwIfError(table, error);
  }

  await wipeTable("transactions", () => supabase.from("transactions").delete().neq("id", NIL_UUID));
  await wipeTable("allocations", () => supabase.from("allocations").delete().neq("id", NIL_UUID));
  await wipeTable("projects", () => supabase.from("projects").delete().neq("id", NIL_UUID));
  await wipeTable("project_statuses", () =>
    supabase.from("project_statuses").delete().neq("id", NIL_UUID),
  );
  await wipeTable("org_members", () =>
    supabase.from("org_members").delete().neq("org_id", PRESERVED_ORG_ID),
  );
  await wipeTable("orgs", () => supabase.from("orgs").delete().neq("id", PRESERVED_ORG_ID));
  await wipeTable("companies", () => supabase.from("companies").delete().neq("id", NIL_UUID));
  await wipeTable("title_companies", () =>
    supabase.from("title_companies").delete().neq("id", NIL_UUID),
  );

  let authUsersRemoved = 0;
  const pageSize = 200;
  let page = 1;
  for (;;) {
    const { data, error } = await retryQuery(
      "auth.listUsers",
      () => supabase.auth.admin.listUsers({ page, perPage: pageSize }),
      (m) => console.warn(`[csv-import] ${m}`),
    );
    if (error) {
      throw new Error(`auth.listUsers failed: ${error.message}`);
    }
    const users = data.users ?? [];
    for (const u of users) {
      if (PRESERVED_USERS.includes(u.id)) continue;
      const { error: delErr } = await retryQuery(
        "auth.deleteUser",
        () => supabase.auth.admin.deleteUser(u.id),
        (m) => console.warn(`[csv-import] ${m}`),
      );
      if (delErr) {
        // A transient failure here leaves a stale auth user behind rather than aborting
        // the wipe; the orphan sweep below and the next import both tolerate that.
        console.error("auth.admin.deleteUser", u.id, delErr.message, isTransientError(delErr.message) ? "(transient, retries exhausted)" : "");
        continue;
      }
      authUsersRemoved++;
    }
    if (users.length < pageSize) break;
    page++;
  }

  let userDelete = supabase.from("users").delete({ count: "exact" });
  for (const id of PRESERVED_USERS) {
    userDelete = userDelete.neq("id", id);
  }
  const { error: userDelErr, count } = await userDelete;
  throwIfError("users", userDelErr);

  return { authUsersRemoved, orphansRemoved: count ?? 0 };
}
