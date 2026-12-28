import type { createAdminClient } from "@/lib/supabase/server";

export type AdminDbClient = Awaited<ReturnType<typeof createAdminClient>>;

/** Status rows used for “active pipeline” checks (everything except Sold), by display `name`. */
export async function fetchNonSoldProjectStatusIds(db: AdminDbClient): Promise<string[]> {
  const { data, error } = await db.from("project_statuses").select("id").neq("name", "Sold");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.id as string);
}

/** Single status id for legacy “active construction only” company delete guard. */
export async function fetchActiveConstructionProjectStatusId(db: AdminDbClient): Promise<string | null> {
  const { data, error } = await db
    .from("project_statuses")
    .select("id")
    .eq("name", "Active Construction")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.id as string | undefined) ?? null;
}
