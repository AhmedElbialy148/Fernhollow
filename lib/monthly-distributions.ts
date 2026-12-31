/**
 * Month-by-month distribution computation for monthly-payment allocations.
 *
 * Manual transactions are treated as advances: each completed month's accrual
 * absorbs outstanding advance dollars before counting as an additional payment.
 * This prevents the "negative amount_due after period reset" bug.
 *
 * **Current (incomplete) month:** automatic / system payments for that month are
 * modeled as **zero** until the month closes — they are booked on the **first day
 * of the following month**. Only manual transactions count as paid in-month.
 *
 * Date parsing / day math: @/lib/utils (UTC helpers).
 */

import {
  parseUTCDate,
  todayUTC,
  getDaysBetweenUTC,
  getEffectiveEndDateUTC,
} from "./utils";
import { accrueInterest, resolveInterestBasis, type InterestBasis } from "./interest-basis";

// ─── Payment-term constants ─────────────────────────────────

const PT_MONTHLY = "monthly";
const PT_ANNUALLY = "annually";
const PT_AT_MATURITY = "at maturity";

/** Normalized payment_term for comparisons (lowercase, trimmed). */
function normalizePaymentTerm(term: string | null | undefined): string {
  if (!term) return "";
  return term.toLowerCase().trim();
}

// ─── Date / label formatting (pure) ───────────────────────

/** `Date` → `YYYY-MM-DD` (UTC). */
function formatDateUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Calendar month key for display, e.g. January 2026 → `"2026-01"`. `monthIndex` is 0-based. */
function monthLabel(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

/** First instant of calendar month in UTC (`monthIndex` 0 = January). */
function utcMonthStart(year: number, monthIndex: number): Date {
  return new Date(Date.UTC(year, monthIndex, 1));
}

/** Last calendar day of month in UTC at 00:00 (used as period end in existing formula). */
function utcMonthEndDate(year: number, monthIndex: number): Date {
  return new Date(Date.UTC(year, monthIndex + 1, 0));
}

// ─── Interest accrual (pure) ───────────────────────────────

/**
 * Interest accrued in `[from, to]`, as the difference of two cumulative accruals measured
 * from the investment date.
 *
 * Accrual is simple for every investment type (capitalization happens by re-basing the
 * position — see @/lib/interest-basis), so this reduces exactly to the previous
 * `(rate/100) * principal * (days/365)` for the slice. Expressing it as a difference from a
 * fixed origin keeps month boundaries seamless and stays correct if the basis ever grows a
 * non-linear term.
 *
 * @param invDate - Investment date; the origin every cumulative accrual is measured from.
 */
function accrualBetween(
  basis: InterestBasis,
  principal: number,
  invDate: Date,
  from: Date,
  to: Date,
): number {
  if (to.getTime() <= from.getTime()) return 0;
  const toTotal = accrueInterest(basis, principal, invDate, to);
  const fromTotal = accrueInterest(basis, principal, invDate, from);
  return Math.max(0, toTotal - fromTotal);
}

// ─── Types ─────────────────────────────────────────────────

/** One manual payment with a resolved UTC calendar date. */
export type ManualTx = { readonly amount: number; readonly date: Date };

export interface MonthBreakdown {
  /** e.g. `"2025-03"` */
  label: string;
  year: number;
  /** 1-based month (Jan = 1). */
  month: number;
  periodStart: string;
  periodEnd: string;
  days: number;
  /** Gross accrual for this period slice. */
  accrual: number;
  /** Sum of manual transaction amounts whose transfer_date falls in this month. */
  manualTxInMonth: number;
  /** Advance pool before adding this month's manual txs. */
  toBeCoveredStart: number;
  /** Portion of advance offset by this month's accrual. */
  absorbed: number;
  /** Advance pool after this month (carried forward). */
  toBeCoveredEnd: number;
  /**
   * Net automatic payment for a **closed** month (`accrual − absorbed`).
   * **0** when `isCurrent` (auto posts on the 1st of the next month).
   */
  virtualAutoPayment: number;
  /**
   * Cash attributed to the month: closed = manual + virtual auto;
   * current = **manual only**.
   */
  totalPaid: number;
  /** All manual txs + virtual autos from **completed** months only. */
  cumulativePaid: number;
  isCurrent: boolean;
  /** Remaining obligation for the open month; **0** when closed. */
  amountDue: number;
}

export interface AllocationDistributionResult {
  paidToDate: number;
  amountDue: number;
  accruedInterest: number;
  /** Advance dollars not yet fully offset (open month only in practice). */
  toBeCovered: number;
  months: MonthBreakdown[];
}

export type AllocationForDistribution = {
  allocation_amount: number;
  /**
   * Principal interest accrues on, when it differs from `allocation_amount`.
   *
   * A reallocated note holds principal + transferred interest in `allocation_amount` so the
   * investor's position reads correctly, but must keep earning on the principal alone.
   * Null (every pre-existing row) means "same as `allocation_amount`".
   */
  accrual_basis_amount?: number | null;
  interest_rate_percentage: number;
  /** Rate period + capitalization. See @/lib/interest-basis. */
  investment_type: string | null;
  investment_date: string | null;
  /** Per-allocation maturity. An **override**; when null the investor's term applies. */
  note_maturity_date: string | null;
  /**
   * The investor's own maturity (`orgs.note_expiration_date`).
   *
   * The business rule is that an investor invests for a period of time, not per project — the
   * money may move between projects during the term, but the term does not restart. So
   * this is the primary maturity and the per-allocation one is the exception.
   */
  investor_note_expiration_date?: string | null;
  status: string;
  inactive_date?: string | null;
  payment_term: string | null;
  transactions: {
    amount: number;
    transfer_date?: string | null;
    from_date?: string | null;
    created_at?: string | null;
    type?: string | null;
  }[];
};

// ─── Raw row → domain input (pure) ─────────────────────────

function toIsoDateString(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  return null;
}

/**
 * Maps a Supabase (or similar) allocation row plus nested `transactions` into
 * {@link AllocationForDistribution}.
 */
export function allocationRowToDistributionInput(allocation: Record<string, unknown>): AllocationForDistribution {
  const txs = allocation.transactions;
  return {
    allocation_amount: Number(allocation.allocation_amount) || 0,
    accrual_basis_amount:
      allocation.accrual_basis_amount == null ? null : Number(allocation.accrual_basis_amount),
    interest_rate_percentage: Number(allocation.interest_rate_percentage) || 0,
    investment_type: (allocation.investment_type as string | null) ?? null,
    investment_date: toIsoDateString(allocation.investment_date),
    note_maturity_date: toIsoDateString(allocation.note_maturity_date),
    // PostgREST types a to-one embed as an array even though it returns an object.
    investor_note_expiration_date: toIsoDateString(
      (Array.isArray(allocation.investor_org)
        ? (allocation.investor_org[0] as { note_expiration_date?: unknown } | undefined)
        : (allocation.investor_org as { note_expiration_date?: unknown } | undefined)
      )?.note_expiration_date,
    ),
    status: String(allocation.status ?? ""),
    inactive_date: toIsoDateString(allocation.inactive_date),
    payment_term: (allocation.payment_term as string | null) ?? null,
    transactions: Array.isArray(txs)
      ? txs.map((t: Record<string, unknown>) => ({
          amount: Number(t.amount),
          transfer_date: (t.transfer_date as string | null) ?? null,
          from_date: (t.from_date as string | null) ?? null,
          created_at: (t.created_at as string | null) ?? null,
          type: (t.type as string | null) ?? null,
        }))
      : [],
  };
}

// ─── Transaction parsing (pure) ───────────────────────────

/**
 * Resolves the event date for a transaction row (`transfer_date` | `from_date` | `created_at`).
 */
function transactionEventDate(tx: AllocationForDistribution["transactions"][0]): Date | null {
  return (
    parseUTCDate(tx.transfer_date) ?? parseUTCDate(tx.from_date) ?? parseUTCDate(tx.created_at)
  );
}

/**
 * The maturity that actually governs this allocation.
 *
 * The per-allocation date wins when set, because a single investment can still be given its
 * own end date; otherwise the investor's term applies. Null means the note has no maturity
 * and accrues to today.
 */
export function effectiveMaturityDate(allocation: AllocationForDistribution): string | null {
  return allocation.note_maturity_date ?? allocation.investor_note_expiration_date ?? null;
}

/**
 * Builds a sorted list of manual (non-automatic) cash events with positive amounts.
 */
function extractManualTransactions(allocation: AllocationForDistribution): ManualTx[] {
  const out: ManualTx[] = [];
  for (const t of allocation.transactions ?? []) {
    if (t.type === "automatic") continue;
    const d = transactionEventDate(t);
    const amt = Number(t.amount);
    if (!d || amt <= 0) continue;
    out.push({ amount: amt, date: d });
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Sum of all manual transaction amounts. */
function sumManualAmounts(txs: readonly ManualTx[]): number {
  return txs.reduce((s, t) => s + t.amount, 0);
}

/** Sum of manuals whose event date falls in the given UTC calendar month. */
function sumManualsInUtcMonth(
  txs: readonly ManualTx[],
  year: number,
  monthIndex: number,
): number {
  return txs.reduce((sum, tx) => {
    if (tx.date.getUTCFullYear() === year && tx.date.getUTCMonth() === monthIndex) {
      return sum + tx.amount;
    }
    return sum;
  }, 0);
}

// ─── Empty / non-monthly results (pure) ───────────────────

const EMPTY_DISTRIBUTION: AllocationDistributionResult = {
  paidToDate: 0,
  amountDue: 0,
  accruedInterest: 0,
  toBeCovered: 0,
  months: [],
};

/**
 * At maturity: if `asOf` is on/after maturity, treat note as fully settled for display.
 */
function distributionAtMaturity(
  accruedInterest: number,
  manualTxSum: number,
  noteMaturity: string | null,
  asOf: Date,
): AllocationDistributionResult {
  const maturityDate = parseUTCDate(noteMaturity);
  if (maturityDate && asOf.getTime() >= maturityDate.getTime()) {
    return {
      paidToDate: accruedInterest,
      amountDue: 0,
      accruedInterest,
      toBeCovered: 0,
      months: [],
    };
  }
  return {
    paidToDate: manualTxSum,
    amountDue: Math.max(0, accruedInterest - manualTxSum),
    accruedInterest,
    toBeCovered: 0,
    months: [],
  };
}

/**
 * Annually: "paid through" last complete year-end plus all manuals; remainder is due.
 */
function distributionAnnually(
  basis: InterestBasis,
  principal: number,
  invDate: Date,
  effEnd: Date,
  accruedInterest: number,
  manualTxSum: number,
  asOf: Date,
): AllocationDistributionResult {
  // Accrual does not count its end date, so completed years end on this year's 1 January.
  const yearStart = new Date(Date.UTC(asOf.getUTCFullYear(), 0, 1));
  const annualPaidEnd = new Date(Math.min(effEnd.getTime(), yearStart.getTime()));
  const annualPaidAccrual =
    invDate.getTime() < yearStart.getTime()
      ? accrualBetween(basis, principal, invDate, invDate, annualPaidEnd)
      : 0;
  return {
    paidToDate: annualPaidAccrual + manualTxSum,
    amountDue: Math.max(0, accruedInterest - (annualPaidAccrual + manualTxSum)),
    accruedInterest,
    toBeCovered: 0,
    months: [],
  };
}

/** Fallback for unknown payment_term: treat like full accrual minus sum(manual). */
function distributionSimpleAccrualMinusManuals(
  accruedInterest: number,
  manualTxSum: number,
): AllocationDistributionResult {
  return {
    paidToDate: manualTxSum,
    amountDue: Math.max(0, accruedInterest - manualTxSum),
    accruedInterest,
    toBeCovered: 0,
    months: [],
  };
}

// ─── Monthly period slice (pure) ───────────────────────────

type MonthPeriodActive = {
  readonly kind: "active";
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly isCurrentMonth: boolean;
};

type MonthPeriodStep = MonthPeriodActive | { readonly kind: "skip" } | { readonly kind: "stop" };

/**
 * For one UTC calendar month, computes the accrual window clamped to investment date,
 * effective end, and `asOf` when that month is still open.
 */
function resolveMonthAccrualPeriod(
  invDate: Date,
  effEnd: Date,
  asOf: Date,
  year: number,
  monthIndex: number,
): MonthPeriodStep {
  const monthStart = utcMonthStart(year, monthIndex);
  const monthEnd = utcMonthEndDate(year, monthIndex);
  const isCurrentMonth = year === asOf.getUTCFullYear() && monthIndex === asOf.getUTCMonth();

  const periodStart = invDate.getTime() > monthStart.getTime() ? invDate : monthStart;
  const periodEndCap = isCurrentMonth ? asOf : monthEnd;
  const periodEnd =
    effEnd.getTime() < periodEndCap.getTime() ? effEnd : periodEndCap;

  if (periodStart.getTime() > periodEnd.getTime()) {
    if (isCurrentMonth || monthStart.getTime() > asOf.getTime()) {
      return { kind: "stop" };
    }
    return { kind: "skip" };
  }

  return { kind: "active", periodStart, periodEnd, isCurrentMonth };
}

// ─── Month row builders (pure) ─────────────────────────────

function buildCompletedMonthBreakdown(params: {
  year: number;
  monthIndex: number;
  periodStart: Date;
  periodEnd: Date;
  monthAccrual: number;
  days: number;
  manualInMonth: number;
  toBeCoveredStart: number;
  absorbed: number;
  toBeCoveredEnd: number;
  virtualAuto: number;
  manualTxSum: number;
  virtualAutoTotalAfter: number;
}): MonthBreakdown {
  const { year, monthIndex, periodStart, periodEnd, monthAccrual, days, manualInMonth } = params;
  return {
    label: monthLabel(year, monthIndex),
    year,
    month: monthIndex + 1,
    periodStart: formatDateUtc(periodStart),
    periodEnd: formatDateUtc(periodEnd),
    days,
    accrual: monthAccrual,
    manualTxInMonth: manualInMonth,
    toBeCoveredStart: params.toBeCoveredStart,
    absorbed: params.absorbed,
    toBeCoveredEnd: params.toBeCoveredEnd,
    virtualAutoPayment: params.virtualAuto,
    totalPaid: manualInMonth + params.virtualAuto,
    cumulativePaid: params.manualTxSum + params.virtualAutoTotalAfter,
    isCurrent: false,
    amountDue: 0,
  };
}

function buildCurrentMonthBreakdown(params: {
  year: number;
  monthIndex: number;
  periodStart: Date;
  periodEnd: Date;
  monthAccrual: number;
  days: number;
  manualInMonth: number;
  toBeCoveredStart: number;
  toBeCoveredAfterManuals: number;
  manualTxSum: number;
  virtualAutoTotal: number;
}): MonthBreakdown {
  const {
    year,
    monthIndex,
    periodStart,
    periodEnd,
    monthAccrual,
    days,
    manualInMonth,
    toBeCoveredStart,
    toBeCoveredAfterManuals,
    manualTxSum,
    virtualAutoTotal,
  } = params;

  const amountDue = Math.max(0, monthAccrual - toBeCoveredAfterManuals);
  const absorbed = Math.min(toBeCoveredAfterManuals, monthAccrual);
  const remainingAdvance = Math.max(0, toBeCoveredAfterManuals - monthAccrual);

  return {
    label: monthLabel(year, monthIndex),
    year,
    month: monthIndex + 1,
    periodStart: formatDateUtc(periodStart),
    periodEnd: formatDateUtc(periodEnd),
    days,
    accrual: monthAccrual,
    manualTxInMonth: manualInMonth,
    toBeCoveredStart,
    absorbed,
    toBeCoveredEnd: remainingAdvance,
    virtualAutoPayment: 0,
    totalPaid: manualInMonth,
    cumulativePaid: manualTxSum + virtualAutoTotal,
    isCurrent: true,
    amountDue,
  };
}

/** Advance next `(year, monthIndex)`; `monthIndex` is 0-based. */
function advanceUtcMonth(year: number, monthIndex: number): { year: number; monthIndex: number } {
  let y = year;
  let m = monthIndex + 1;
  if (m > 11) {
    m = 0;
    y += 1;
  }
  return { year: y, monthIndex: m };
}

/**
 * Steps the monthly walk: one iteration mutates cursor and optionally appends a row.
 * Returns `done` with final API result when the open month is processed or loop ends.
 */
function runMonthlyWalk(params: {
  invDate: Date;
  effEnd: Date;
  asOf: Date;
  basis: InterestBasis;
  principal: number;
  manualTxs: ManualTx[];
  manualTxSum: number;
  accruedInterest: number;
}): AllocationDistributionResult {
  const { invDate, effEnd, asOf, basis, principal, manualTxs, manualTxSum, accruedInterest } = params;

  let toBeCovered = 0;
  let virtualAutoTotal = 0;
  const months: MonthBreakdown[] = [];

  let year = invDate.getUTCFullYear();
  let monthIndex = invDate.getUTCMonth();

  for (;;) {
    const step = resolveMonthAccrualPeriod(invDate, effEnd, asOf, year, monthIndex);

    if (step.kind === "stop") {
      return {
        paidToDate: manualTxSum + virtualAutoTotal,
        amountDue: 0,
        accruedInterest,
        toBeCovered,
        months,
      };
    }

    if (step.kind === "skip") {
      const next = advanceUtcMonth(year, monthIndex);
      year = next.year;
      monthIndex = next.monthIndex;
      continue;
    }

    const { periodStart, periodEnd, isCurrentMonth } = step;
    const manualInMonth = sumManualsInUtcMonth(manualTxs, year, monthIndex);
    const toBeCoveredStart = toBeCovered;
    const toBeCoveredAfterManuals = toBeCovered + manualInMonth;

    if (isCurrentMonth) {
      const monthAccrual = accrualBetween(basis, principal, invDate, periodStart, periodEnd);
      const days = getDaysBetweenUTC(periodStart, periodEnd);
      const row = buildCurrentMonthBreakdown({
        year,
        monthIndex,
        periodStart,
        periodEnd,
        monthAccrual,
        days,
        manualInMonth,
        toBeCoveredStart,
        toBeCoveredAfterManuals,
        manualTxSum,
        virtualAutoTotal,
      });
      months.push(row);
      const remainingAdvance = Math.max(0, toBeCoveredAfterManuals - monthAccrual);
      return {
        paidToDate: manualTxSum + virtualAutoTotal,
        amountDue: row.amountDue,
        accruedInterest,
        toBeCovered: remainingAdvance,
        months,
      };
    }

    // For completed months, accrue up to the first day of the next month so
    // consecutive periods are seamless (no lost "overnight" days at boundaries).
    const accrualEnd = utcMonthStart(year, monthIndex + 1);
    const cappedAccrualEnd = effEnd.getTime() < accrualEnd.getTime() ? effEnd : accrualEnd;
    const monthAccrual = accrualBetween(basis, principal, invDate, periodStart, cappedAccrualEnd);
    const days = getDaysBetweenUTC(periodStart, cappedAccrualEnd);

    const absorbed = Math.min(toBeCoveredAfterManuals, monthAccrual);
    toBeCovered = toBeCoveredAfterManuals - absorbed;
    const virtualAuto = monthAccrual - absorbed;
    virtualAutoTotal += virtualAuto;

    months.push(
      buildCompletedMonthBreakdown({
        year,
        monthIndex,
        periodStart,
        periodEnd,
        monthAccrual,
        days,
        manualInMonth,
        toBeCoveredStart,
        absorbed,
        toBeCoveredEnd: toBeCovered,
        virtualAuto,
        manualTxSum,
        virtualAutoTotalAfter: virtualAutoTotal,
      }),
    );

    const next = advanceUtcMonth(year, monthIndex);
    year = next.year;
    monthIndex = next.monthIndex;

    if (utcMonthStart(year, monthIndex).getTime() > asOf.getTime()) {
      return {
        paidToDate: manualTxSum + virtualAutoTotal,
        amountDue: 0,
        accruedInterest,
        toBeCovered,
        months,
      };
    }
  }
}

/**
 * Validates numeric/date inputs shared by all branches.
 */
function validateAllocationCore(
  allocation: AllocationForDistribution,
  asOf: Date,
):
  | { ok: false }
  | {
      ok: true;
      invDate: Date;
      effEnd: Date;
      principal: number;
      basis: InterestBasis;
      accruedInterest: number;
      manualTxs: ManualTx[];
      manualTxSum: number;
    } {
  const invDate = parseUTCDate(allocation.investment_date);
  /**
   * Interest earns on the accrual basis, which is the original principal for a reallocated
   * note. Everything else (the investor's position, equity, board totals) still uses
   * `allocation_amount`. This is what stops transferred interest earning interest.
   */
  const basisAmount = Number(allocation.accrual_basis_amount) || 0;
  const principal =
    basisAmount > 0 ? basisAmount : Number(allocation.allocation_amount) || 0;
  const rate = Number(allocation.interest_rate_percentage) || 0;

  if (!invDate || principal <= 0 || rate < 0) {
    return { ok: false };
  }

  // Resolved once, here, so every branch below accrues on the same basis. Note the basis
  // depends only on investment_type and the rate — never on payment_term.
  const basis = resolveInterestBasis(allocation.investment_type, rate);

  // Resolved here so the whole engine sees one maturity: the allocation's own when set,
  // otherwise the investor's term.
  const maturity = effectiveMaturityDate(allocation);
  const effEnd = getEffectiveEndDateUTC(
    maturity,
    allocation.inactive_date ?? null,
    allocation.status,
    asOf,
  );

  if (effEnd.getTime() < invDate.getTime()) {
    return { ok: false };
  }

  const manualTxs = extractManualTransactions(allocation);
  const manualTxSum = sumManualAmounts(manualTxs);
  const accruedInterest = accrueInterest(basis, principal, invDate, effEnd);

  return {
    ok: true,
    invDate,
    effEnd,
    principal,
    basis,
    accruedInterest,
    manualTxs,
    manualTxSum,
  };
}

/**
 * Walks month-by-month from investment date through `asOf` (default: today UTC),
 * computing paid-to-date, amount due, gross accrued interest, remaining advance pool,
 * and per-month breakdown.
 *
 * @param allocation - Principal, rate, dates, payment_term, and transactions.
 * @param asOf - Valuation instant; defaults to {@link todayUTC}.
 *
 * **Monthly (`payment_term === "monthly"`)** — for each **closed** month:
 * 1. Accrual for the slice `[max(monthStart, inv), min(monthEnd|asOf, effEnd)]`.
 * 2. Manuals dated in that month increase the advance pool `toBeCovered`.
 * 3. `absorbed = min(toBeCovered, accrual)`; virtual auto = `accrual - absorbed`; pool decreases by `absorbed`.
 *
 * **Open month:** no virtual auto yet; `totalPaid` = manuals only; `amountDue = max(0, accrual - pool)`.
 *
 * Other terms return empty `months` and use closed-form totals.
 */
export function computeAllocationDistribution(
  allocation: AllocationForDistribution,
  asOf?: Date,
): AllocationDistributionResult {
  const ref = asOf ?? todayUTC();
  const pt = normalizePaymentTerm(allocation.payment_term);

  const core = validateAllocationCore(allocation, ref);
  if (!core.ok) {
    // Nothing accrues, for example on a note whose balance moved elsewhere, but the payments
    // recorded on it were still made.
    return { ...EMPTY_DISTRIBUTION, paidToDate: sumManualAmounts(extractManualTransactions(allocation)) };
  }

  const { invDate, effEnd, principal, basis, accruedInterest, manualTxs, manualTxSum } = core;

  // `accruedInterest` is already final at this point — every branch below only decides how
  // much of it counts as paid. Payment term must never change the accrued figure itself.
  if (pt === PT_AT_MATURITY) {
    return distributionAtMaturity(accruedInterest, manualTxSum, effectiveMaturityDate(allocation), ref);
  }

  if (pt === PT_ANNUALLY) {
    return distributionAnnually(basis, principal, invDate, effEnd, accruedInterest, manualTxSum, ref);
  }

  if (pt !== PT_MONTHLY) {
    return distributionSimpleAccrualMinusManuals(accruedInterest, manualTxSum);
  }

  return runMonthlyWalk({
    invDate,
    effEnd,
    asOf: ref,
    basis,
    principal,
    manualTxs,
    manualTxSum,
    accruedInterest,
  });
}

/** Delegates to {@link computeAllocationDistribution}; returns `amountDue` only. */
export function getRemainingAmountToBePaid(allocation: AllocationForDistribution): number {
  return computeAllocationDistribution(allocation).amountDue;
}
