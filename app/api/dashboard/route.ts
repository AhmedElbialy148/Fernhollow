/**
 * dashboard API Route
 * 
 * Purpose: Returns pre-aggregated dashboard summary data, optionally filtered
 *          by company, investor, and/or project
 * Used in: features/dashboard/tanstack/handler.ts (fetchDashboardSummary)
 * Why: Aggregation happens server-side so the client receives ready-to-render
 *      numbers and chart data — no heavy computation in the browser
 * 
 * Query params (all optional, `;;`-separated for multi-select):
 *   ?company=Fernhollow+Holdings;;Fernhollow+Construction
 *   &investor=Jordan+Ellis
 *   &project=1420+Alder+Creek+Rd...
 * 
 * Steps:
 * 1. Authenticate and authorise the caller
 * 2. Parse optional filter query params
 * 3. Fetch all raw data from Supabase in parallel
 * 4. Build the full tableRows first (company/investor/project per allocation)
 * 5. Apply filters to tableRows → derive the set of active project IDs
 * 6. Filter the other raw arrays by active project IDs
 * 7. Run aggregation functions on the filtered arrays
 * 8. Return the aggregated summary JSON
 */

import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { computeVisibleProjectIds } from "@/lib/projects-visibility";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";
import {
  aggregatePrivateInvestmentAndDistributed,
  buildLeverageEquityChartRows,
  computeNetEquity,
  countAllocationsWithMaturityInRange,
  dashboardInvestorPositionFromProjects,
  sumPortfolioAfterRepairValue,
  sumPortfolioMortgages,
} from "@/lib/calculations";

/**
 * GET /api/dashboard
 * WHY: Single endpoint that returns the full dashboard summary,
 *      scoped by optional company/investor/project filters
 * HOW: Fetches everything, filters post-query, then aggregates
 * F-05: for non-internal callers every read below is constrained to the
 *       projects their orgs can see — no more cross-tenant aggregates / PII.
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.DASHBOARD, "can_view")],
  handler: async function dashboardSummary(request, ctx) {
  try {
    const principal = asAppPrincipal(ctx.principal);

    //////////////////////////////////////////////////////////////////////////
    // 2. Parse optional filter params from URL
    //    Values are ";;" delimited to avoid conflicts with commas in names
    //////////////////////////////////////////////////////////////////////////
    const { searchParams } = new URL(request.url);
    const companyFilter  = searchParams.get("company")?.split(";;").filter(Boolean) ?? [];
    const investorFilter = searchParams.get("investor")?.split(";;").filter(Boolean) ?? [];
    const projectFilter  = searchParams.get("project")?.split(";;").filter(Boolean) ?? [];
    const hasFilters = companyFilter.length > 0 || investorFilter.length > 0 || projectFilter.length > 0;

    //////////////////////////////////////////////////////////////////////////
    // 3. Date boundaries for expiration queries
    //////////////////////////////////////////////////////////////////////////
    const now = new Date();
    const in14Days = new Date(now);
    in14Days.setDate(now.getDate() + 14);
    const in30Days = new Date(now);
    in30Days.setDate(now.getDate() + 30);

    const db = await createAdminClient();

    //////////////////////////////////////////////////////////////////////////
    // 3b. Tenant scope (F-05): internal callers see everything; everyone else
    //     is constrained to the projects their orgs can see.
    //////////////////////////////////////////////////////////////////////////
    const ownOrgIds = principal.orgMemberships.map((m) => m.org_id);
    const visibleIds = principal.isInternal ? null : await computeVisibleProjectIds(db, ownOrgIds);
    const scopeById = <T>(q: T): T => (visibleIds ? (q as any).in("id", visibleIds) : q);
    const scopeByProjectId = <T>(q: T): T => (visibleIds ? (q as any).in("project_id", visibleIds) : q);
    // Investors share projects, so rows that identify a single allocation (who invested, how
    // much is maturing) must also be limited to the caller's own orgs.
    const scopeToOwnAllocations = <T>(q: T): T =>
      visibleIds ? (scopeByProjectId(q) as any).in("investor_org_id", ownOrgIds) : q;

    //////////////////////////////////////////////////////////////////////////
    // 4. Fetch all raw data in parallel (scoped to visible projects)
    //////////////////////////////////////////////////////////////////////////
    const [
      { data: allProjectsRaw },
      { data: allAllocationsRaw },
      { data: projectsWithCompanyRaw },
      { data: upcomingExpirationsRaw },
      { data: leverageEquityProjectsRaw },
      { data: recentAllocationsForTableRaw },
      { data: statusRowsRaw },
    ] = await Promise.all([
      scopeById(db.from("projects").select("id, address, after_repair_value, mortgage_amount, company_id, companies(name)")),
      scopeByProjectId(db
        .from("allocations")
        .select(
          "allocation_amount, accrual_basis_amount, interest_rate_percentage, investment_type, investment_date, inactive_date, status, note_maturity_date, payment_term, project_id, investor_org:orgs(note_expiration_date), transactions(amount, transfer_date, created_at)",
        )),
      scopeById(db.from("projects").select("id, company_id, after_repair_value, companies(name)")),
      scopeToOwnAllocations(db
        .from("allocations")
        .select("allocation_amount, note_maturity_date, project_id, project:projects(address)")
        .gte("note_maturity_date", now.toISOString().split("T")[0])
        .lte("note_maturity_date", in14Days.toISOString().split("T")[0])
        .order("note_maturity_date", { ascending: true })),
      scopeById(db
        .from("projects")
        .select(
          "id, address, after_repair_value, mortgage_amount, company_id, companies(name), allocations(allocation_amount, accrual_basis_amount, interest_rate_percentage, investment_type, investment_date, inactive_date, status, note_maturity_date, payment_term, investor_org:orgs(note_expiration_date), transactions(amount, transfer_date, created_at))",
        )
        .order("created_at", { ascending: false })
        .limit(1000)),
      scopeToOwnAllocations(db
        .from("allocations")
        .select("id, created_at, project_id, investor_org:orgs(name), project:projects(id, address, company:companies(name))")
        .order("created_at", { ascending: false })
        .limit(1000)),
      scopeById(db.from("projects").select("id, company_id, after_repair_value, companies(name), project_status:project_statuses(name, include_in_arv)")),
    ]);

    //////////////////////////////////////////////////////////////////////////
    // 5. Build full tableRows and apply filters to determine active projects
    //    WHY: tableRows already contains company/investor/project per allocation,
    //         making it the natural place to apply all three filter dimensions
    //////////////////////////////////////////////////////////////////////////
    const allTableRows = (recentAllocationsForTableRaw ?? []).map((a: any) => ({
      id: a.id,
      created_at: typeof a.created_at === "string" ? a.created_at : new Date(a.created_at).toISOString(),
      company: a.project?.company?.name ?? "",
      investor: a.investor_org?.name ?? "",
      project: a.project?.address ?? "",
      _projectId: a.project?.id ?? a.project_id ?? "",
    }));

    // Apply company/investor/project filters to tableRows
    let filteredTableRows = allTableRows;
    if (companyFilter.length) {
      filteredTableRows = filteredTableRows.filter((r) => companyFilter.includes(r.company));
    }
    if (investorFilter.length) {
      filteredTableRows = filteredTableRows.filter((r) => investorFilter.includes(r.investor));
    }
    if (projectFilter.length) {
      filteredTableRows = filteredTableRows.filter((r) => projectFilter.includes(r.project));
    }

    // Set of project IDs that survive the filter
    const activeProjectIds = hasFilters
      ? new Set(filteredTableRows.map((r) => r._projectId).filter(Boolean))
      : null; // null means "all projects"

    //////////////////////////////////////////////////////////////////////////
    // 6. Filter raw arrays by activeProjectIds before aggregating
    //    WHY: All aggregation functions should only see the filtered subset
    //////////////////////////////////////////////////////////////////////////
    const filterByProjectId = <T extends Record<string, any>>(rows: T[], idKey: string): T[] => {
      if (!activeProjectIds) return rows;
      return rows.filter((r) => activeProjectIds.has(r[idKey]));
    };

    const filterByProjectAddress = <T extends Record<string, any>>(rows: T[], addrGetter: (r: T) => string | undefined): T[] => {
      if (!activeProjectIds) return rows;
      // For rows that join through project address — fall back to matching against filtered project addresses
      const activeAddresses = new Set(filteredTableRows.map((r) => r.project));
      return rows.filter((r) => {
        const addr = addrGetter(r);
        return addr ? activeAddresses.has(addr) : false;
      });
    };

    // Projects (have their own id)
    const allProjects      = filterByProjectId(allProjectsRaw ?? [], "id");
    const projectsWithCo   = filterByProjectId(projectsWithCompanyRaw ?? [], "id");
    const leverageEqProj   = filterByProjectId(leverageEquityProjectsRaw ?? [], "id");
    const statusRows       = filterByProjectId(statusRowsRaw ?? [], "id");

    // Allocations (have project_id)
    const allAllocations     = filterByProjectId(allAllocationsRaw ?? [], "project_id");
    const upcomingExp        = filterByProjectId(upcomingExpirationsRaw ?? [], "project_id");

    //////////////////////////////////////////////////////////////////////////
    // 6b. Drop sold properties from the money figures
    //     WHY: the headline numbers describe the position *today*. A sold deal's ARV,
    //     mortgage and investor capital are no longer on the books, and counting them
    //     inflated net equity above total ARV. The dashboard answers
    //     "what is our position now", so closed deals stay out of it.
    //     Charts and counts below (projects by status/company) deliberately keep them,
    //     so Fernhollow can still see how many deals have closed.
    //////////////////////////////////////////////////////////////////////////
    // The embed arrives as an object or a single-element array depending on the join.
    const statusEmbed = (embed: unknown): { include_in_arv?: boolean } | null => {
      if (embed == null) return null;
      const e = embed as { include_in_arv?: boolean } | { include_in_arv?: boolean }[];
      return (Array.isArray(e) ? e[0] : e) ?? null;
    };
    const excludedProjectIds = new Set(
      (statusRowsRaw ?? [])
        .filter((r) => statusEmbed((r as { project_status?: unknown }).project_status)?.include_in_arv === false)
        .map((r) => String((r as { id: string }).id)),
    );
    const excludeFromTotals = <T extends Record<string, any>>(rows: T[], idKey: string): T[] =>
      excludedProjectIds.size === 0 ? rows : rows.filter((r) => !excludedProjectIds.has(String(r[idKey])));

    const openProjects       = excludeFromTotals(allProjects, "id");
    const openLeverageEqProj = excludeFromTotals(leverageEqProj, "id");
    const openAllocations    = excludeFromTotals(allAllocations, "project_id");
    const openUpcomingExp    = excludeFromTotals(upcomingExp, "project_id");

    //////////////////////////////////////////////////////////////////////////
    // 7. Aggregate — same logic as original, but on filtered arrays
    //////////////////////////////////////////////////////////////////////////
    const totalArv       = sumPortfolioAfterRepairValue(openProjects);
    const totalMortgages = sumPortfolioMortgages(openProjects);

    const { totalPrivateInvestment, totalDistributed } =
      aggregatePrivateInvestmentAndDistributed(openAllocations as Record<string, unknown>[]);

    const expiringIn30Count = countAllocationsWithMaturityInRange(openAllocations, now, in30Days);

    /**
     * Composition is reported two ways — by project count and by ARV — so the dashboard can
     * toggle between them. One big property and one small one are the same slice by number
     * and very different slices by value, which is the whole point of the toggle.
     */
    const projectsByStatusMap: Record<string, number> = {};
    const arvByStatusMap: Record<string, number> = {};
    const arvByCompanyMap: Record<string, number> = {};
    const arvOf = (row: unknown): number =>
      Number((row as { after_repair_value?: unknown })?.after_repair_value) || 0;
    type StatusEmbed = { name?: string } | { name?: string }[] | null | undefined;
    const statusName = (embed: StatusEmbed): string => {
      if (embed == null) return "Unknown";
      const n = Array.isArray(embed) ? embed[0]?.name : embed.name;
      return n?.trim() ? n : "Unknown";
    };
    for (const r of statusRows) {
      const row = r as { project_status?: StatusEmbed };
      const s = statusName(row.project_status);
      projectsByStatusMap[s] = (projectsByStatusMap[s] ?? 0) + 1;
      arvByStatusMap[s] = (arvByStatusMap[s] ?? 0) + arvOf(r);
    }

    // Projects by company
    const projectsByCompanyMap: Record<string, number> = {};
    for (const p of projectsWithCo) {
      const name = (p as any).companies?.name ?? "Unknown";
      projectsByCompanyMap[name] = (projectsByCompanyMap[name] ?? 0) + 1;
      arvByCompanyMap[name] = (arvByCompanyMap[name] ?? 0) + arvOf(p);
    }

    // Current investment position
    const { totalCurrentInvestment, totalUnpaidAccruedInterest } =
      dashboardInvestorPositionFromProjects(openLeverageEqProj);

    const netEquity = computeNetEquity(totalArv, totalMortgages, totalCurrentInvestment);

    // Leverage vs equity chart rows — sold deals have no leverage or equity left to plot.
    const leverageEquity = buildLeverageEquityChartRows(openLeverageEqProj);

    // Timeline expirations — a sold deal's note is settled, not upcoming.
    const timelineExpirations = openUpcomingExp.map((a: any) => {
      const mat = new Date(a.note_maturity_date);
      const month = String(mat.getMonth() + 1).padStart(2, "0");
      const day   = String(mat.getDate()).padStart(2, "0");
      const year  = mat.getFullYear();
      return {
        date: `${month}/${day}/${year}`,
        note: `Note expiration — ${a.project?.address ?? "Unknown project"}`,
        amount: Number(a.allocation_amount) || 0,
      };
    });

    // Final tableRows — strip the internal _projectId field
    const tableRows = filteredTableRows.map(({ _projectId, ...rest }) => rest);

    //////////////////////////////////////////////////////////////////////////
    // 8. Return aggregated summary
    //////////////////////////////////////////////////////////////////////////
    return NextResponse.json(
      {
        // Counted over the same set the money figures use. It previously counted
        // `allProjects`, so the card said "live projects" while including statuses that
        // every dollar figure beside it excluded.
        liveProjects: openProjects.length,
        totalPortfolioArv: totalArv,
        totalMortgages,
        totalPrivateInvestment,
        totalCurrentInvestment: Math.round(totalCurrentInvestment),
        totalAccruedInterest: Math.round(totalUnpaidAccruedInterest * 100) / 100,
        totalDistributed,
        netEquity: Math.round(netEquity),
        expiringIn30Days: expiringIn30Count,
        projectsByStatus: projectsByStatusMap,
        projectsByCompany: projectsByCompanyMap,
        arvByStatus: arvByStatusMap,
        arvByCompany: arvByCompanyMap,
        leverageEquity,
        timelineExpirations,
        tableRows,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error fetching dashboard summary:", error);
    return NextResponse.json({ error: "Failed to fetch dashboard summary" }, { status: 500 });
  }
  },
});
