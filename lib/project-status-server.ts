import type { createAdminClient } from "@/lib/supabase/server";

export type AdminDbClient = Awaited<ReturnType<typeof createAdminClient>>;

/** Status rows used for “active pipeline” checks (everything except Sold), by display `name`. */
export async function fetchNonSoldProjectStatusIds(db: AdminDbClient): Promise<string[]> {
  const { data, error } = await db.from("project_statuses").select("id").neq("name", "Sold");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.id as string);
}

/**
 * Makes one status the default and returns it. The database allows a single default, so the
 * old one is cleared first. Call this last, after everything that can still fail.
 */
export async function makeDefaultStatus(db: AdminDbClient, id: string) {
  const { error: clearError } = await db
    .from("project_statuses")
    .update({ is_default: false })
    .eq("is_default", true)
    .neq("id", id);
  if (clearError) throw clearError;
  const { data, error } = await db.from("project_statuses").update({ is_default: true }).eq("id", id).select().single();
  if (error) throw error;
  return data;
}
