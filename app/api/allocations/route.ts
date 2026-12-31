import { createAdminClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { parseDDMMYYYY } from "@/lib/utils";
import { AllocationInvestmentTypeEnum, AllocationStatusEnum, ModuleKey } from "@/lib/constants";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";
import {
  allocationRowToDistributionInput,
  computeAllocationDistribution,
} from "@/lib/monthly-distributions";

/**
 * Fields a caller may change on an existing allocation. Excludes the identity /
 * ownership FKs (investor_org_id, project_id, company_id, created_by_user_id)
 * and timestamps, so a PUT can never re-assign an allocation to another org or
 * project or rewrite who created it (F-02). Money/terms remain editable for
 * internal staff who hold INVESTORS.can_edit.
 */
const ALLOWED_ALLOCATION_UPDATE_FIELDS = [
  "allocation_amount",
  "interest_rate_percentage",
  "profit_split_percentage",
  "investment_method",
  "investment_type",
  "payment_term",
  "note_maturity_date",
  "investment_date",
  "status",
  "inactive_date",
] as const;

/**
 * Build a sanitized allocation update payload from a request body: an explicit
 * allowlist (never `...body`), numeric coercion, DD/MM/YYYY date parsing, and
 * the active→inactive `inactive_date` stamp. Shared by the single and bulk PUT
 * routes.
 *
 * @param body - the raw request body for one allocation update
 * @param existing - the current row (for the active→inactive transition and the accrual basis)
 * @returns a payload containing only allowlisted, normalized fields
 */
export function buildAllocationUpdateData(
  body: any,
  existing: { status?: string | null; allocation_amount?: unknown; accrual_basis_amount?: unknown },
): Record<string, unknown> {
  const update: Record<string, unknown> = {};
  for (const key of ALLOWED_ALLOCATION_UPDATE_FIELDS) {
    if (body[key] !== undefined) update[key] = body[key];
  }
  if (update.allocation_amount !== undefined) {
    const amount = Number(update.allocation_amount);
    update.allocation_amount = amount;
    // Interest accrues on the basis when there is one, so it has to follow the edited amount.
    const basis = Number(existing.accrual_basis_amount) || 0;
    if (basis > 0) {
      const newBasis = basis + amount - (Number(existing.allocation_amount) || 0);
      update.accrual_basis_amount = newBasis > 0 ? newBasis : null;
    }
  }
  if (update.interest_rate_percentage !== undefined)
    update.interest_rate_percentage = Number(update.interest_rate_percentage);
  if (update.profit_split_percentage !== undefined && update.profit_split_percentage !== null)
    update.profit_split_percentage = Number(update.profit_split_percentage);
  if (body.note_maturity_date !== undefined)
    update.note_maturity_date = body.note_maturity_date ? parseDDMMYYYY(body.note_maturity_date) : null;
  if (body.investment_date !== undefined)
    update.investment_date = body.investment_date ? parseDDMMYYYY(body.investment_date) : null;
  if (
    existing.status === AllocationStatusEnum.ACTIVE &&
    body.status &&
    body.status !== AllocationStatusEnum.ACTIVE
  ) {
    update.inactive_date = new Date().toISOString().split("T")[0];
  }
  return update;
}

// F-20: narrow created_by to id+name — staff email/phone must not leak into reads.
const ALLOCATION_SELECT =
  "*, investor_org:orgs(*), created_by:users(id, name), project:projects(*, company:companies(*), project_status:project_statuses(*)), transactions(*)";

export function mapAllocationsVariables(allocationsList: any[]) {
  if (!allocationsList || !Array.isArray(allocationsList)) return [];
  return allocationsList.map((allocation) => {
    const allocationAmount = Number(allocation.allocation_amount) || 0;
    const interestRatePercentage = Number(allocation.interest_rate_percentage) || 0;
    const profitSplitPercentage = allocation.profit_split_percentage
      ? Number(allocation.profit_split_percentage)
      : null;

    const dist = computeAllocationDistribution(allocationRowToDistributionInput(allocation));
    const accruedRemaining = Math.max(0, dist.accruedInterest - dist.paidToDate);

    const project = allocation.project
      ? {
          ...allocation.project,
          purchase_price: allocation.project.purchase_price
            ? Number(allocation.project.purchase_price)
            : null,
          rehab_budget: allocation.project.rehab_budget ? Number(allocation.project.rehab_budget) : null,
          after_repair_value: allocation.project.after_repair_value
            ? Number(allocation.project.after_repair_value)
            : null,
          mortgage_amount: allocation.project.mortgage_amount
            ? Number(allocation.project.mortgage_amount)
            : null,
        }
      : allocation.project;

    let days_left = null;
    if (allocation.note_maturity_date) {
      const maturity = new Date(allocation.note_maturity_date as string);
      const today = new Date();
      days_left = Math.ceil((maturity.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    }

    return {
      ...allocation,
      allocation_amount: allocationAmount,
      interest_rate_percentage: interestRatePercentage,
      profit_split_percentage: profitSplitPercentage,
      distributed_to_date: Number(dist.paidToDate.toFixed(2)),
      accrued_interest_gross: Number(dist.accruedInterest.toFixed(2)),
      accrued_interest: Number(accruedRemaining.toFixed(2)),
      amount_due: Number(dist.amountDue.toFixed(2)),
      project,
      current_investment: Number((allocationAmount + (dist.accruedInterest ?? 0)).toFixed(2)),
      days_left,
      months: dist.months,
    };
  });
}

function buildAllocationCreateData(body: any, createdByUserId: string) {
  const {
    investor_org_id,
    project_id,
    company_id,
    allocation_amount,
    interest_rate_percentage,
    investment_method,
    investment_type,
    profit_split_percentage,
    payment_term,
    note_maturity_date,
    investment_date,
  } = body;
  return {
    investor_org_id,
    project_id,
    ...(company_id ? { company_id } : {}),
    created_by_user_id: createdByUserId,
    allocation_amount: Number(allocation_amount),
    interest_rate_percentage: Number(interest_rate_percentage),
    investment_method: investment_method ?? "cash",
    // Annual simple interest is Fernhollow's real-world default; every legacy note is
    // "X% Annualized". Defaulting to "compounded interest" was safe only while the
    // column drove no math.
    investment_type: investment_type ?? AllocationInvestmentTypeEnum.ANNUAL_INTEREST,
    profit_split_percentage: profit_split_percentage ? Number(profit_split_percentage) : null,
    payment_term: payment_term ?? "monthly",
    note_maturity_date: note_maturity_date ? parseDDMMYYYY(note_maturity_date) : null,
    investment_date: investment_date ? parseDDMMYYYY(investment_date) : null,
    status: "active",
  };
}

/**
 * GET /api/allocations
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function listAllocations(request, ctx) {
  try {
    const principal = asAppPrincipal(ctx.principal);

    const { searchParams } = new URL(request.url);
    const investorOrgIdsParam = searchParams.get("investorOrgIds");
    const projectIdsParam = searchParams.get("projectIds");
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "10", 10)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const db = await createAdminClient();
    let query = db
      .from("allocations")
      .select(ALLOCATION_SELECT, { count: "exact" })
      .order("created_at", { ascending: false });

    const isInternalUser = principal.isInternal;
    if (!isInternalUser) {
      const userOrgIds = principal.orgMemberships.map((m) => m.org_id);
      query = query.in("investor_org_id", userOrgIds);
    } else if (investorOrgIdsParam) {
      const orgIds = investorOrgIdsParam.split(",").map((id) => id.trim()).filter(Boolean);
      if (orgIds.length > 0) query = query.in("investor_org_id", orgIds);
    }

    if (projectIdsParam) {
      const projectIds = projectIdsParam.split(",").map((id) => id.trim()).filter(Boolean);
      if (projectIds.length > 0) query = query.in("project_id", projectIds);
    }

    const { data: allocations, count, error } = await query.range(from, to);
    if (error) {
      return NextResponse.json({ error: "Failed to fetch allocations" }, { status: 500 });
    }

    const mappedAllocations = mapAllocationsVariables(allocations ?? []);
    const totalPages = Math.ceil((count ?? 0) / limit);

    return NextResponse.json(
      {
        data: mappedAllocations,
        total: count ?? 0,
        page,
        limit,
        totalPages,
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Error fetching allocations:", error);
    return NextResponse.json({ error: "Failed to fetch allocations" }, { status: 500 });
  }
  },
});

/**
 * POST /api/allocations
 */
export const POST = defineRoute({
  // F-14: creation now requires INVESTORS.can_create (was auth-only). The
  // per-item org-membership check below remains as defense-in-depth.
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_create")],
  handler: async function createAllocations(request, ctx) {
    try {
      const principal = asAppPrincipal(ctx.principal);

      const body = await request.json();
      const isBulk = Array.isArray(body);
      const items = isBulk ? body : [body];

      if (items.length === 0) {
        return NextResponse.json({ error: "No allocations to create" }, { status: 400 });
      }

      const isInternalUser = principal.isInternal;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const investor_org_id = item?.investor_org_id;
        if (
          !investor_org_id ||
          !item?.project_id ||
          item?.allocation_amount == null ||
          item?.interest_rate_percentage == null
        ) {
          return NextResponse.json(
            {
              error: `Item ${i + 1}: Missing required fields (investor_org_id, project_id, allocation_amount, interest_rate_percentage)`,
            },
            { status: 400 },
          );
        }
        const isMemberOfOrg = principal.orgMemberships.some((m) => m.org_id === investor_org_id);
        if (!isInternalUser && !isMemberOfOrg) {
          return NextResponse.json(
            { error: "Forbidden: Not a member of the investing organization" },
            { status: 403 },
          );
        }
      }

      const db = await createAdminClient();
      const insertRows = items.map((item: any) => buildAllocationCreateData(item, principal.id));
      const { data: created, error } = await db
        .from("allocations")
        .insert(insertRows)
        .select(ALLOCATION_SELECT);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const mapped = mapAllocationsVariables(created ?? []);
      if (isBulk) {
        return NextResponse.json({ data: mapped }, { status: 201 });
      }
      return NextResponse.json(mapped[0], { status: 201 });
    } catch (error: any) {
      console.error("Error creating allocation(s):", error);
      return NextResponse.json({ error: "Failed to create allocation(s)" }, { status: 500 });
    }
  },
});
