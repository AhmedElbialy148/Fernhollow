/**
 * Accrual, allocation, and dashboard portfolio formulas. Date helpers live in @/lib/utils.
 */

import {
  allocationRowToDistributionInput,
  computeAllocationDistribution,
} from "./monthly-distributions";
import {
  getDaysBetween,
  getDaysBetweenUTC,
  parseUTCDate,
  toDateOnly,
} from "./utils";

// ─── Dashboard: row shapes (minimal fields for pure math) ───

/** Project row for ARV / mortgage totals. */
export interface ProjectArvMortgageRow {
  readonly after_repair_value?: unknown;
  readonly mortgage_amount?: unknown;
}

/** Project row for per-property leverage vs equity (chart). */
export interface LeverageEquityProjectRow {
  readonly address?: unknown;
  readonly after_repair_value?: unknown;
  readonly mortgage_amount?: unknown;
  readonly allocations?: readonly Record<string, unknown>[] | null;
}

/** One row for the leverage vs equity chart. */
export interface LeverageEquityChartRow {
  readonly address: string;
  readonly leverage: number;
  readonly equity: number;
}

// ─── Dashboard portfolio (GET /api/dashboard) ───

/**
 * Sum of `after_repair_value` across all projects (coerced to number).
 */
export function sumPortfolioAfterRepairValue(
  projects: readonly ProjectArvMortgageRow[]
): number {
  return projects.reduce((s, p) => s + Number(p.after_repair_value ?? 0), 0);
}

/**
 * Sum of `mortgage_amount` across all projects (coerced to number).
 */
export function sumPortfolioMortgages(
  projects: readonly ProjectArvMortgageRow[]
): number {
  return projects.reduce((s, p) => s + Number(p.mortgage_amount ?? 0), 0);
}

/**
 * Total committed principal (`allocation_amount`) and total distributions paid to date
 * across all allocations, using the same distribution engine as the rest of the app.
 */
export function aggregatePrivateInvestmentAndDistributed(
  allocations: readonly Record<string, unknown>[]
): { totalPrivateInvestment: number; totalDistributed: number } {
  return allocations.reduce<{
    totalPrivateInvestment: number;
    totalDistributed: number;
  }>(
    (acc, a) => {
      const dist = computeAllocationDistribution(
        allocationRowToDistributionInput(a)
      );
      return {
        totalPrivateInvestment:
          acc.totalPrivateInvestment + Number(a.allocation_amount ?? 0),
        totalDistributed: acc.totalDistributed + dist.paidToDate,
      };
    },
    { totalPrivateInvestment: 0, totalDistributed: 0 }
  );
}

export interface DashboardInvestorPositionTotals {
  /** Sum of principal + unpaid accrued (accrued interest minus paid-to-date, floored at 0) per allocation. */
  totalCurrentInvestment: number;
  /** Sum of unpaid accrued only (same accrued term as `totalCurrentInvestment`, without principal). */
  totalUnpaidAccruedInterest: number;
}

/**
 * For each allocation: `principal + max(0, accruedInterest - paidToDate)` for “current” value,
 * and `max(0, accruedInterest - paidToDate)` for unpaid accrued alone.
 */
export function dashboardInvestorPositionFromAllocations(
  allocations: readonly Record<string, unknown>[]
): DashboardInvestorPositionTotals {
  let totalCurrentInvestment = 0;
  let totalUnpaidAccruedInterest = 0;
  for (const a of allocations) {
    const dist = computeAllocationDistribution(
      allocationRowToDistributionInput(a)
    );
    const unpaidAccrued = Math.max(0, dist.accruedInterest - dist.paidToDate);
    const principal = Number(a.allocation_amount) || 0;
    totalUnpaidAccruedInterest += unpaidAccrued;
    totalCurrentInvestment += principal + unpaidAccrued;
  }
  return { totalCurrentInvestment, totalUnpaidAccruedInterest };
}

/**
 * Same as {@link dashboardInvestorPositionFromAllocations} but flattens allocations from many projects.
 */
export function dashboardInvestorPositionFromProjects(
  projects: readonly { allocations?: readonly Record<string, unknown>[] | null }[]
): DashboardInvestorPositionTotals {
  let totalCurrentInvestment = 0;
  let totalUnpaidAccruedInterest = 0;
  for (const project of projects) {
    const allocs = project.allocations ?? [];
    const part = dashboardInvestorPositionFromAllocations(allocs);
    totalCurrentInvestment += part.totalCurrentInvestment;
    totalUnpaidAccruedInterest += part.totalUnpaidAccruedInterest;
  }
  return { totalCurrentInvestment, totalUnpaidAccruedInterest };
}

/** Per-project board metrics (aligned with dashboard: principal + unpaid accrued on notes). */
export interface ProjectBoardMetrics {
  investor_capital: number;
  investor_current_value: number;
  equity: number;
  /** Ratio `(mortgage + investor_current_value) / ARV` when ARV is positive. */
  leverage_percentage: number;
}

/**
 * Project row metrics for the portfolio board: same investor-current definition as
 * {@link dashboardInvestorPositionFromAllocations}, with equity and leverage from ARV and mortgage.
 */
export function computeProjectBoardMetrics(
  afterRepairValue: number,
  mortgageAmount: number,
  allocations: readonly Record<string, unknown>[]
): ProjectBoardMetrics {
  const investor_capital = allocations.reduce(
    (s, a) => s + Number(a.allocation_amount ?? 0),
    0
  );
  const { totalCurrentInvestment: investor_current_value } =
    dashboardInvestorPositionFromAllocations(allocations);
  const equity = afterRepairValue - mortgageAmount - investor_current_value;
  const leverage_percentage =
    afterRepairValue > 0
      ? (mortgageAmount + investor_current_value) / afterRepairValue
      : 0;
  return {
    investor_capital,
    investor_current_value,
    equity,
    leverage_percentage,
  };
}

/**
 * Portfolio net equity: `totalArv - totalMortgages - totalCurrentInvestment`.
 * `totalCurrentInvestment` here is principal + unpaid accrued on investor notes (see dashboard helpers above).
 */
export function computeNetEquity(
  totalArv: number,
  totalMortgages: number,
  totalCurrentInvestment: number
): number {
  return totalArv - totalMortgages - totalCurrentInvestment;
}

/**
 * Per property: `leverage = mortgage + investorCurrent`, `equity = arv - leverage`,
 * where `investorCurrent` matches {@link dashboardInvestorPositionFromAllocations} for that project’s allocations.
 */
export function buildLeverageEquityChartRows(
  projects: readonly LeverageEquityProjectRow[]
): LeverageEquityChartRow[] {
  return projects.map((p) => {
    const mortgage = Number(p.mortgage_amount) || 0;
    const arv = Number(p.after_repair_value) || 0;
    const { totalCurrentInvestment: investorCurrent } =
      dashboardInvestorPositionFromAllocations(p.allocations ?? []);
    const leverage = mortgage + investorCurrent;
    const equity = arv - leverage;
    const address =
      typeof p.address === "string" && p.address.trim()
        ? p.address
        : "Unknown";
    return {
      address,
      leverage: Math.round(leverage),
      equity: Math.round(equity),
    };
  });
}

/**
 * Active allocations maturing in `[rangeStart, rangeEnd]` inclusive, soonest first.
 * Pass UTC dates without a time (see `todayUTC`), or notes maturing on the first day are missed.
 *
 * Uses the same precedence as the accrual engine's `effectiveMaturityDate`: the
 * allocation's own date when set, otherwise the investor's term
 * (`orgs.note_expiration_date`). Reading only the allocation column would under-report,
 * since maturity now lives on the investor for all but overridden notes.
 */
export function allocationsMaturingInRange<T extends {
    status?: unknown;
    note_maturity_date?: unknown;
    /**
     * PostgREST types a to-one embed as an array even though it returns an object, so
     * both shapes are accepted and normalized below.
     */
    investor_org?: { note_expiration_date?: unknown } | { note_expiration_date?: unknown }[] | null;
  }>(
  allocations: readonly T[],
  rangeStart: Date,
  rangeEnd: Date
): { allocation: T; maturity: Date }[] {
  return allocations.flatMap((a) => {
    if (String(a.status ?? "").toLowerCase() === "inactive") return [];
    const org = Array.isArray(a.investor_org) ? a.investor_org[0] : a.investor_org;
    const raw = a.note_maturity_date ?? org?.note_expiration_date ?? null;
    const maturity = raw ? parseUTCDate(String(raw)) : null;
    return maturity && maturity >= rangeStart && maturity <= rangeEnd ? [{ allocation: a, maturity }] : [];
  }).sort((a, b) => a.maturity.getTime() - b.maturity.getTime());
}

/**
 * Accrued interest for a period: (rate/100) * amount * (days/365).
 * Single source of truth for allocation accrual formula.
 */
export function accrualForPeriod(
  allocationAmount: number,
  interestRatePct: number,
  startDate: Date,
  endDate: Date
): number {
  if (allocationAmount <= 0 || interestRatePct < 0) return 0;
  const days = getDaysBetween(startDate, endDate);
  return (interestRatePct / 100) * allocationAmount * (days / 365);
}

/**
 * Gross accrued interest from investment date to end date.
 * For net (minus paid-to-date), use computeAllocationDistribution from monthly-distributions.ts.
 */
export function getAccruedInterest(
  allocationAmount: number,
  interestRatePct: number,
  investmentDate: Date,
  endDate: Date,
): number {
  if (!investmentDate || allocationAmount <= 0 || interestRatePct < 0) return 0;
  const start = toDateOnly(investmentDate);
  const end = toDateOnly(endDate);
  if (end.getTime() < start.getTime()) return 0;
  const days = getDaysBetween(start, end);
  return (interestRatePct / 100) * allocationAmount * (days / 365);
}

/**
 * Accrual for a period using UTC date math: (rate/100) * amount * (days/365).
 * Matches _dist_accrual in get_distributions_with_facets.sql. Use with parseUTCDate / todayUTC from utils.
 * Note: First two args are (interestRatePct, allocationAmount) to match existing call sites.
 */
export function accrualForPeriodUTC(
  interestRatePct: number,
  allocationAmount: number,
  startDate: Date,
  endDate: Date
): number {
  if (allocationAmount <= 0 || interestRatePct < 0) return 0;
  const days = getDaysBetweenUTC(startDate, endDate);
  return (interestRatePct / 100) * allocationAmount * (days / 365);
}

