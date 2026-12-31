import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { toCsv } from "@/lib/utils-server";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";

/** Distribution row returned by the API. */
export interface DistributionRow {
  id: string;
  company: string;
  investor: string;
  property: string;
  type: string;
  allocation_amount: number | null;
  interestRate: number | null;
  paidToDate: number | null;
  amount: number;
  accruedInterest: number | null;
  noteMaturityDate: string | null;
  status: string;
  date: string;
  investment_date: string | null;
  rowType: "distribution" | "transaction" | "mortgage";
}

function mapRpcRow(r: Record<string, unknown>): DistributionRow {
  return {
    id: String(r.id ?? ""),
    company: String(r.company ?? ""),
    investor: String(r.investor ?? ""),
    property: String(r.property ?? ""),
    type: String(r.type ?? ""),
    allocation_amount: r.allocation_amount != null ? Number(r.allocation_amount) : null,
    interestRate: r.interest_rate != null ? Number(r.interest_rate) : null,
    paidToDate: r.paid_to_date != null ? Number(r.paid_to_date) : null,
    amount: Number(r.amount_due ?? 0),
    accruedInterest: r.accrued_interest != null ? Number(r.accrued_interest) : null,
    noteMaturityDate: r.note_maturity_date ? String(r.note_maturity_date) : null,
    status: String(r.status ?? ""),
    date: r.investment_date ? String(r.investment_date) : (r.row_date ? String(r.row_date) : ""),
    investment_date: r.investment_date ? String(r.investment_date) : null,
    rowType: (r.row_type as DistributionRow["rowType"]) ?? "distribution",
  };
}

/**
 * GET /api/allocations/distributions
 *
 * Calls get_distributions_with_facets RPC — filtering, sorting, pagination, and
 * facets are all handled in SQL.
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.MONTHLY_DISTRIBUTIONS, "can_view")],
  handler: async function listDistributions(request, ctx) {
  try {
    const principal = asAppPrincipal(ctx.principal);

    const { searchParams } = new URL(request.url);
    const exportAsCsv = searchParams.get("export_as") === "csv";

    const monthParam = searchParams.get("month");
    let p_filter_year: number | null = null;
    let p_filter_month: number | null = null;
    if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
      const [y, m] = monthParam.split("-").map(Number);
      p_filter_year = y;
      p_filter_month = m;
    }

    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = exportAsCsv
      ? 100_000
      : Math.min(500, Math.max(1, parseInt(searchParams.get("limit") || "50", 10)));
    const offset = (page - 1) * limit;

    const isInternalUser = principal.isInternal;
    const userOrgIds: string[] = principal.orgMemberships.map((m) => m.org_id);

    const sortParam = searchParams.get("sort");
    let sortColumn = "date";
    let sortDirection = "desc";
    if (sortParam?.trim()) {
      const [col, dir] = sortParam.split(":").map((s) => s?.trim());
      if (col) sortColumn = col;
      if (dir === "asc" || dir === "desc") sortDirection = dir;
    }

    const parseNum = (key: string): number | null => {
      const v = searchParams.get(key);
      if (v == null) return null;
      const n = Number(v);
      return Number.isNaN(n) ? null : n;
    };

    /** One param per value, never split on commas: addresses and company names contain them. */
    const listParam = (key: string): string[] | null => {
      const values = searchParams.getAll(key).map((s) => s.trim()).filter(Boolean);
      return values.length > 0 ? values : null;
    };

    const db = await createAdminClient();

    const { data: rpcResult, error } = await db.rpc("get_distributions_with_facets", {
      p_filter_month,
      p_filter_year,
      p_user_org_ids: userOrgIds.length > 0 ? userOrgIds : null,
      p_is_internal: isInternalUser,
      p_investor_org_ids: searchParams.get("investorOrgIds")?.split(",").filter(Boolean) ?? null,
      p_project_ids: searchParams.get("projectIds")?.split(",").filter(Boolean) ?? null,
      p_company_names: listParam("company_names"),
      p_investor_search: searchParams.get("investor_search") || null,
      p_property_items: listParam("property"),
      p_type_items: listParam("type"),
      p_status_items: listParam("status"),
      p_date_start: searchParams.get("date_filter_start") || null,
      p_date_end: searchParams.get("date_filter_end") || null,
      p_maturity_date_start: searchParams.get("noteMaturityDate_filter_start") || null,
      p_maturity_date_end: searchParams.get("noteMaturityDate_filter_end") || null,
      p_allocation_amount_min: parseNum("allocation_amount_filter_from"),
      p_allocation_amount_max: parseNum("allocation_amount_filter_to"),
      p_interest_rate_min: parseNum("interestRate_filter_from"),
      p_interest_rate_max: parseNum("interestRate_filter_to"),
      p_limit: limit,
      p_offset: offset,
      p_sort_column: sortColumn,
      p_sort_direction: sortDirection,
    });

    if (error) {
      console.error("RPC get_distributions_with_facets error:", error);
      return NextResponse.json({ error: "Failed to fetch distributions" }, { status: 500 });
    }

    const data = ((rpcResult as any)?.data ?? []).map(mapRpcRow);
    const total = (rpcResult as any)?.total ?? 0;
    const uniqueValues = (rpcResult as any)?.uniqueValues ?? {};
    // Totals for the whole filtered period, not just this page — drives the score cards.
    const summary = (rpcResult as any)?.summary ?? {};

    if (exportAsCsv) {
      // Re-keyed to snake_case so the headers read "Interest Rate" and "Paid To Date"
      // rather than "InterestRate"/"PaidToDate" — toCsv builds labels by splitting on
      // underscores, which does nothing for camelCase keys.
      const csvRows = (data as unknown as Record<string, unknown>[]).map((r) => ({
        company: r.company ?? "",
        investor: r.investor ?? "",
        property: r.property ?? "",
        type: r.type ?? "",
        allocation_amount: r.allocation_amount ?? "",
        interest_rate: r.interestRate ?? "",
        paid_to_date: r.paidToDate ?? "",
        amount: r.amount ?? "",
        accrued_interest: r.accruedInterest ?? "",
        note_maturity_date: r.noteMaturityDate ?? "",
        status: r.status ?? "",
        date: r.date ?? "",
        investment_date: r.investment_date ?? "",
        row_type: r.rowType ?? "",
      }));
      const csv = toCsv(csvRows as unknown as Record<string, unknown>[]);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="monthly-distributions.csv"',
        },
      });
    }

    return NextResponse.json(
      {
        data,
        total,
        uniqueValues,
        summary,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      { status: 200 },
    );
  } catch (err: unknown) {
    console.error("Error fetching distributions:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch distributions" },
      { status: 500 },
    );
  }
  },
});
