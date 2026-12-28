/**
 * @file lib/projects-visibility.ts
 * Tenant visibility for projects. A non-internal caller may see a project only
 * when one of their orgs is its lender / realtor / contractor, or holds an
 * allocation in it. Shared by the project list route and the dashboard so the
 * same boundary is applied everywhere (F-05).
 */
import type { createAdminClient } from "@/lib/supabase/server";

type DbClient = Awaited<ReturnType<typeof createAdminClient>>;

/**
 * Compute the set of project ids a caller's orgs can see.
 *
 * @param db - service-role client
 * @param userOrgIds - the caller's org ids
 * @returns the de-duplicated list of visible project ids (empty when none)
 */
export async function computeVisibleProjectIds(
  db: DbClient,
  userOrgIds: string[],
): Promise<string[]> {
  if (!userOrgIds || userOrgIds.length === 0) return [];

  const { data: allocProjectIds } = await db
    .from("allocations")
    .select("project_id")
    .in("investor_org_id", userOrgIds);
  const projectIdsFromAlloc = (allocProjectIds ?? []).map((a: any) => a.project_id);

  const orgList = userOrgIds.join(",");
  const { data: visibleProjects } = await db
    .from("projects")
    .select("id")
    .or(
      `lender_org_id.in.(${orgList}),realtor_org_id.in.(${orgList}),contractor_org_id.in.(${orgList})`,
    );
  const projectIdsFromRoles = (visibleProjects ?? []).map((p: any) => p.id);

  return [...new Set([...projectIdsFromRoles, ...projectIdsFromAlloc])];
}
