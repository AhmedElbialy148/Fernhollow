import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { EXPORT_CSV_LIMIT, toCsv } from "@/lib/utils-server";
import { CLOSEOUT_CLEAR_LABEL, CLOSEOUT_NEEDED_LABEL } from "@/lib/constants";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, asAppPrincipal } from "@/shared/api/guards/rbac";
import { computeProjectBoardMetrics, type ProjectBoardMetrics } from "@/lib/calculations";
import {
  fetchAllocationsByProjectId,
  fetchProjectArvMortgageById,
  mergeProjectBoardMetrics,
  passesEquityLeverageFilters,
  projectNeedsCloseout,
  PROJECTS_FACETS_MAX_FETCH,
  sortEnrichedProjects,
  sortSpecsNeedDistributionSort,
  sumMetricsForProjects,
  type EquityLeverageFilterParams,
  type ProjectSortSpec,
} from "@/lib/project-board-enrichment";

function stripRpcProjectRow(project: Record<string, unknown>): Record<string, unknown> {
  const out = { ...project };
  for (const key of Object.keys(out)) {
    if (key.startsWith("f_") || key.endsWith("_json")) delete out[key];
  }
  return out;
}

function numSearchParam(searchParams: URLSearchParams, key: string): number | null {
  const raw = searchParams.get(key);
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * GET /api/projects/with-facets
 * Get all projects with optional filters and pagination using Supabase RPC.
 * Optional query: export_as=csv returns a CSV file instead of JSON.
 *
 * Investor current value, equity, and leverage are computed in this route using
 * the same month-by-month distribution engine as the dashboard (see computeProjectBoardMetrics).
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function projectsWithFacets(request, ctx) {
  try {
    const principal = asAppPrincipal(ctx.principal);

    const { searchParams } = new URL(request.url);
    const exportAsCsv = searchParams.get("export_as") === "csv";

    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = exportAsCsv
      ? EXPORT_CSV_LIMIT
      : Math.min(1000, Math.max(1, parseInt(searchParams.get("limit") || "10", 10)));
    const offset = (page - 1) * limit;

    const sortParam = searchParams.get("sort");
    const p_sort_specs: ProjectSortSpec[] =
      sortParam && sortParam.trim()
        ? sortParam.split(",").map((part) => {
            const [col, dir] = part.split(":").map((s) => s.trim());
            const d = dir?.toLowerCase() === "desc" ? "desc" : "asc";
            return { column: col || "created_at", direction: d };
          })
        : [{ column: "created_at", direction: "desc" }];

    const equityLeverage: EquityLeverageFilterParams = {
      equityMin: numSearchParam(searchParams, "equity_filter_from"),
      equityMax: numSearchParam(searchParams, "equity_filter_to"),
      leverageMin: numSearchParam(searchParams, "leverage_percentage_filter_from"),
      leverageMax: numSearchParam(searchParams, "leverage_percentage_filter_to"),
    };

    const hasEquityLeverageFilter =
      equityLeverage.equityMin != null ||
      equityLeverage.equityMax != null ||
      equityLeverage.leverageMin != null ||
      equityLeverage.leverageMax != null;

    /**
     * Closeout filter. Like equity and leverage, `needs_closeout` is derived in this route
     * rather than in SQL, so it is filtered here — which means the full list has to be
     * fetched first or the count and pagination would describe the wrong set.
     * Selected values are the rendered labels, matching how the picker presents them.
     */
    const closeoutSelection = searchParams
      .getAll("needs_closeout")
      .flatMap((v) => v.split(","))
      .map((v) => v.trim())
      .filter(Boolean);
    const hasCloseoutFilter = closeoutSelection.length > 0 && closeoutSelection.length < 2;
    const closeoutWanted = closeoutSelection.some((v) => /needs\s*closeout/i.test(v));

    const needsFullList =
      exportAsCsv ||
      hasEquityLeverageFilter ||
      hasCloseoutFilter ||
      sortSpecsNeedDistributionSort(p_sort_specs);

    const rpcLimit = needsFullList
      ? exportAsCsv
        ? EXPORT_CSV_LIMIT
        : PROJECTS_FACETS_MAX_FETCH
      : limit;
    const rpcOffset = needsFullList ? 0 : offset;

    const supabase = await createAdminClient();
    const isInternalUser = principal.isInternal;
    const userOrgIds = principal.orgMemberships.map((m) => m.org_id);

    const statusRaw = searchParams.get("status");
    const p_statuses = statusRaw
      ? statusRaw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
      : null;

    const { data: rpcResult, error } = await supabase.rpc("get_projects_with_facets", {
      p_search: searchParams.get("search"),
      p_address_search: searchParams.get("address_search"),
      p_company_ids: searchParams.get("company_ids")?.split(",").filter(Boolean),
      p_lender_ids: searchParams.get("lender_ids")?.split(",").filter(Boolean),
      p_statuses,
      // Never null: the SQL function reads null as "no restriction".
      p_user_org_ids: userOrgIds,
      p_is_internal: isInternalUser,
      p_facet_columns: ["company", "lender", "status"],

      p_investor_capital_min: numSearchParam(searchParams, "investor_capital_filter_from"),
      p_investor_capital_max: numSearchParam(searchParams, "investor_capital_filter_to"),
      p_equity_min: numSearchParam(searchParams, "equity_filter_from"),
      p_equity_max: numSearchParam(searchParams, "equity_filter_to"),
      p_leverage_min: numSearchParam(searchParams, "leverage_percentage_filter_from"),
      p_leverage_max: numSearchParam(searchParams, "leverage_percentage_filter_to"),

      p_arv_min: numSearchParam(searchParams, "after_repair_value_filter_from"),
      p_arv_max: numSearchParam(searchParams, "after_repair_value_filter_to"),
      p_mortgage_min: numSearchParam(searchParams, "mortgage_amount_filter_from"),
      p_mortgage_max: numSearchParam(searchParams, "mortgage_amount_filter_to"),
      p_monthly_mortgage_payment_min: numSearchParam(
        searchParams,
        "monthly_mortgage_payment_filter_from"
      ),
      p_monthly_mortgage_payment_max: numSearchParam(
        searchParams,
        "monthly_mortgage_payment_filter_to"
      ),
      p_purchase_price_min: numSearchParam(searchParams, "purchase_price_filter_from"),
      p_purchase_price_max: numSearchParam(searchParams, "purchase_price_filter_to"),
      p_rehab_budget_min: numSearchParam(searchParams, "rehab_budget_filter_from"),
      p_rehab_budget_max: numSearchParam(searchParams, "rehab_budget_filter_to"),
      p_purchase_closing_date_start: searchParams.get("purchase_closing_date_filter_start") || null,
      p_purchase_closing_date_end: searchParams.get("purchase_closing_date_filter_end") || null,
      p_limit: rpcLimit,
      p_offset: rpcOffset,
      p_sort_specs: p_sort_specs,
    });

    if (error) throw error;

    const rpc = rpcResult as {
      data: Record<string, unknown>[];
      total: number;
      uniqueValues: unknown;
      summary?: { total_arv: number; total_equity: number; total_investor_capital: number };
      filtered_project_ids?: string[];
    };
    const rawRows = Array.isArray(rpc.data) ? rpc.data : [];
    const filteredIds: string[] =
      Array.isArray(rpc.filtered_project_ids) && rpc.filtered_project_ids.length > 0
        ? rpc.filtered_project_ids.map((id) => String(id))
        : rawRows.map((r) => String(r.id));

    const allocationMap = await fetchAllocationsByProjectId(supabase, filteredIds);
    const arvMap = await fetchProjectArvMortgageById(supabase, filteredIds);

    const enrichWithMetrics = (row: Record<string, unknown>): Record<string, unknown> => {
      const id = String(row.id);
      const arv = Number(row.after_repair_value) || 0;
      const mort = Number(row.mortgage_amount) || 0;
      const allocs = allocationMap.get(id) ?? [];
      const metrics = computeProjectBoardMetrics(arv, mort, allocs);
      return {
        ...mergeProjectBoardMetrics(row, metrics),
        // Filed under Closed Properties but the closeout flow never ran, so this
        // project's investors still hold live allocations. Surfaced on the board.
        needs_closeout: projectNeedsCloseout(id, allocationMap, arvMap),
      };
    };

    const metricsFromRow = (row: Record<string, unknown>): ProjectBoardMetrics => ({
      investor_capital: Number(row.investor_capital) || 0,
      investor_current_value: Number(row.investor_current_value) || 0,
      equity: Number(row.equity) || 0,
      leverage_percentage: Number(row.leverage_percentage) || 0,
    });

    const summary = sumMetricsForProjects(filteredIds, allocationMap, arvMap, equityLeverage);

    /**
     * Closeout facet. Built here because `needs_closeout` is derived in this route and the
     * SQL function knows nothing about it, so it never appeared in the top filter box —
     * only the column header, which derives its options from the rows on screen.
     * Counted over every filtered project, not the current page.
     */
    let closeoutNeeded = 0;
    for (const id of filteredIds) {
      if (projectNeedsCloseout(id, allocationMap, arvMap)) closeoutNeeded++;
    }
    const closeoutClear = filteredIds.length - closeoutNeeded;
    const uniqueValues = {
      ...(rpc.uniqueValues as Record<string, unknown>),
      needs_closeout_unique_values: [
        { id: CLOSEOUT_NEEDED_LABEL, title: CLOSEOUT_NEEDED_LABEL, available: closeoutNeeded, total: closeoutNeeded },
        { id: CLOSEOUT_CLEAR_LABEL, title: CLOSEOUT_CLEAR_LABEL, available: closeoutClear, total: closeoutClear },
      ],
    };

    let data: Record<string, unknown>[] = rawRows.map(stripRpcProjectRow);

    let responseTotal = rpc.total;

    if (needsFullList) {
      let enriched = rawRows.map(stripRpcProjectRow).map(enrichWithMetrics);
      if (hasEquityLeverageFilter) {
        enriched = enriched.filter((row) =>
          passesEquityLeverageFilters(metricsFromRow(row), equityLeverage)
        );
      }
      if (hasCloseoutFilter) {
        enriched = enriched.filter((row) => Boolean(row.needs_closeout) === closeoutWanted);
      }
      enriched = sortEnrichedProjects(enriched, p_sort_specs);
      responseTotal = enriched.length;
      if (exportAsCsv) {
        data = enriched;
      } else {
        data = enriched.slice(offset, offset + limit);
      }
    } else {
      data = data.map(enrichWithMetrics);
    }

    if (exportAsCsv) {
      /**
       * Flatten to what the board actually shows, in the board's column order.
       *
       * The export previously handed the raw RPC rows to `toCsv`, so joined records
       * (company, lender, title company, status) stringified to "[object Object]" and the
       * file carried every internal field alongside them — foreign keys, badge colours,
       * `manual_sorting`. Only the joined `name` is useful in a spreadsheet.
       */
      const nameOf = (v: unknown): string =>
        v && typeof v === "object" ? String((v as { name?: unknown }).name ?? "") : "";
      const num = (v: unknown): number | "" => (typeof v === "number" ? v : "");

      const csvRows = data.map((row) => ({
        address: row.address ?? "",
        owner: nameOf(row.company),
        lender: nameOf(row.lender_org),
        title_company: nameOf(row.title_company),
        status: nameOf(row.project_status),
        purchase_closing_date: row.purchase_closing_date ?? "",
        closing_date: row.closing_date ?? "",
        sale_date: row.sale_date ?? "",
        purchase_price: num(row.purchase_price),
        rehab_budget: num(row.rehab_budget),
        after_repair_value: num(row.after_repair_value),
        loan_amount: num(row.mortgage_amount),
        monthly_mortgage_payment: num(row.monthly_mortgage_payment),
        investor_capital: num(row.investor_capital),
        equity: num(row.equity),
        leverage_percentage: num(row.leverage_percentage),
        closeout: row.needs_closeout ? CLOSEOUT_NEEDED_LABEL : CLOSEOUT_CLEAR_LABEL,
      }));

      const csv = toCsv(csvRows as unknown as Record<string, unknown>[]);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="projects.csv"',
        },
      });
    }

    return NextResponse.json(
      {
        data,
        total: responseTotal,
        uniqueValues,
        summary,
        page,
        limit,
        totalPages: Math.ceil(responseTotal / limit) || 0,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("Error fetching projects:", error);
    return NextResponse.json({ error: "Failed to fetch projects" }, { status: 500 });
  }
  },
});
