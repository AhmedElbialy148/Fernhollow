/**
 * @file lib/projects-visibility.ts
 * Tenant visibility for projects. A non-internal caller may see a project only
 * when one of their orgs is its lender / realtor / contractor, or holds an
 * allocation in it. Shared by the project list route and the dashboard so the
 * same boundary is applied everywhere (F-05). Which allocations they see inside a
 * visible project is a separate rule: see `visibleAllocations`.
 */
import type { createAdminClient } from "@/lib/supabase/server";

type DbClient = Awaited<ReturnType<typeof createAdminClient>>;

/** PostgREST `or` filter: projects where one of these orgs is lender, realtor or contractor. */
export function partnerProjectFilter(orgIds: string[]): string {
  const list = orgIds.join(",");
  return `lender_org_id.in.(${list}),realtor_org_id.in.(${list}),contractor_org_id.in.(${list})`;
}

/**
 * The allocations of one project that a caller may see: all of them for internal staff and
 * the project's lender, realtor or contractor, otherwise only those of the caller's own orgs.
 */
export function visibleAllocations<A extends { investor_org_id: string }>(
  project: {
    lender_org_id?: string | null;
    realtor_org_id?: string | null;
    contractor_org_id?: string | null;
    allocations?: A[] | null;
  },
  caller: { isInternal: boolean; orgIds: string[] },
): A[] {
  const allocations = project.allocations ?? [];
  const isPartner = [project.lender_org_id, project.realtor_org_id, project.contractor_org_id].some(
    (orgId) => orgId && caller.orgIds.includes(orgId),
  );
  if (caller.isInternal || isPartner) return allocations;
  return allocations.filter((a) => caller.orgIds.includes(a.investor_org_id));
}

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

  const { data: visibleProjects } = await db
    .from("projects")
    .select("id")
    .or(partnerProjectFilter(userOrgIds));
  const projectIdsFromRoles = (visibleProjects ?? []).map((p: any) => p.id);

  return [...new Set([...projectIdsFromRoles, ...projectIdsFromAlloc])];
}
