/**
 * Interest accrual basis: turns `allocations.investment_type` into an effective annual rate
 * plus, for compounding notes, the schedule on which the position should be re-based.
 *
 * Single source of truth for the accrual formula. Mirrored in SQL by `_dist_accrual` in
 * `prisma/functions/get-distributions-with-facets.sql` — **change both together**.
 *
 * Three invariants this module exists to protect:
 *
 * 1. **`payment_term` is not an input here.** Payment term is the frequency at which the
 *    daily accrual is paid out; it must never change how much interest accrues or when it
 *    capitalizes. Keeping it out of these signatures is the mechanism that enforces that.
 *
 * 2. **Day count is ACT/ACT (ISDA).** Each calendar year's elapsed days are divided by
 *    *that year's own* length — 366 in a leap year, 365 otherwise — rather than by a flat
 *    365. Established by reconciling against the property-management system's own
 *    accrued balances: on positions whose term crosses a leap year ACT/ACT matches to the
 *    cent-level rounding, while a flat /365 runs high. Spans inside a single non-leap year are
 *    identical under both, which is why the earlier single-year reconciliation could not
 *    tell them apart. See {@link yearFraction}.
 *
 * 3. **Accrual is always simple; compounding happens by re-basing, never in the formula.**
 *    AppFolio capitalizes by closing a position and opening a new one at the grown
 *    principal, so an imported principal already contains prior interest. Compounding
 *    inside the accrual as well would double-count that interest. `capitalization` below therefore only says *when a re-basing is
 *    due*; it never changes what {@link accrueInterest} returns.
 */

import { AllocationInvestmentTypeEnum } from "./constants";

/** Milliseconds in a day. Dates here are UTC date-only, so no DST correction is needed. */
const MS_PER_DAY = 86_400_000;

/** Months per year, for annualizing a monthly rate (nominal, not effective). */
const MONTHS_PER_YEAR = 12;

/**
 * How often the position should be re-based so accrued interest becomes principal.
 * `"none"` means the note never capitalizes.
 */
export type CapitalizationInterval = "none" | "annual";

export interface InterestBasis {
  /** Effective **annual** rate as a percentage, whatever period the stored rate was in. */
  annualRatePct: number;
  /**
   * Re-basing schedule. Drives {@link nextCapitalizationDate} only — deliberately **not**
   * an input to {@link accrueInterest}, which is always simple. See the module note.
   */
  capitalization: CapitalizationInterval;
}

/**
 * Normalized investment_type for comparison. The column is unconstrained text, so values
 * can arrive with stray case or whitespace from CSV import or the legacy test harness.
 */
function normalizeInvestmentType(investmentType: string | null | undefined): string {
  if (!investmentType) return "";
  return investmentType.toLowerCase().trim();
}

/**
 * Resolves the effective annual rate and capitalization interval implied by an
 * allocation's investment type.
 *
 * Unknown values fall back to treating the stored rate as annual and simple, which is how
 * every rate behaved before investment_type was wired into the math — an unrecognized
 * value degrades to the previous behaviour rather than to zero interest.
 *
 * @param investmentType - `allocations.investment_type`.
 * @param ratePct - `allocations.interest_rate_percentage`, in the type's own period.
 */
export function resolveInterestBasis(
  investmentType: string | null | undefined,
  ratePct: number,
): InterestBasis {
  const rate = Number.isFinite(ratePct) ? ratePct : 0;

  switch (normalizeInvestmentType(investmentType)) {
    case AllocationInvestmentTypeEnum.MONTHLY_INTEREST:
      return { annualRatePct: rate * MONTHS_PER_YEAR, capitalization: "none" };

    case AllocationInvestmentTypeEnum.COMPOUNDED_INTEREST:
      // Annual rate, accrued simple. "annual" schedules a re-basing, it does not compound
      // the formula — see the module note on double-counting imported principals.
      return { annualRatePct: rate, capitalization: "annual" };

    case AllocationInvestmentTypeEnum.PROFIT_SPLIT:
      // Profit-split investors take an ownership share; the rate column is not interest.
      return { annualRatePct: 0, capitalization: "none" };

    case AllocationInvestmentTypeEnum.ANNUAL_INTEREST:
    default:
      return { annualRatePct: rate, capitalization: "none" };
  }
}

/** Length of the calendar year containing `date`, in days. */
function daysInYearOf(date: Date): number {
  const year = date.getUTCFullYear();
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / MS_PER_DAY;
}

/** UTC midnight on 1 January of the given year. */
function januaryFirstUTC(year: number): number {
  return Date.UTC(year, 0, 1);
}

/**
 * Elapsed time in years under ACT/ACT (ISDA): the span is split at each calendar-year
 * boundary and each part is divided by the length of its own year.
 *
 * Computed in closed form rather than by walking the years, so the SQL mirror
 * (`_dist_year_fraction`) can stay a single inlinable expression.
 *
 * @returns 0 when `end` is at or before `start`.
 */
function yearFraction(start: Date, end: Date): number {
  const from = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const to = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  if (to <= from) return 0;

  const startYear = start.getUTCFullYear();
  const endYear = end.getUTCFullYear();
  if (startYear === endYear) return (to - from) / MS_PER_DAY / daysInYearOf(start);

  const headDays = (januaryFirstUTC(startYear + 1) - from) / MS_PER_DAY;
  const tailDays = (to - januaryFirstUTC(endYear)) / MS_PER_DAY;
  const wholeYearsBetween = endYear - startYear - 1;

  return (
    headDays / daysInYearOf(start) + wholeYearsBetween + tailDays / daysInYearOf(end)
  );
}

/**
 * Simple interest over `[start, end]`: `(annualRate/100) * principal * yearFraction`.
 */
function simpleAccrual(
  annualRatePct: number,
  principal: number,
  start: Date,
  end: Date,
): number {
  if (principal <= 0 || annualRatePct <= 0) return 0;
  return (annualRatePct / 100) * principal * yearFraction(start, end);
}

/**
 * Same calendar day in a later year, clamped to month end so a 29 Feb start does not
 * roll into 1 March on common years.
 */
function anniversaryUTC(start: Date, yearsLater: number): Date {
  const year = start.getUTCFullYear() + yearsLater;
  const month = start.getUTCMonth();
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(start.getUTCDate(), lastDayOfMonth);
  return new Date(Date.UTC(year, month, day));
}

/**
 * Interest accrued between two UTC date-only instants under the given basis.
 *
 * **Always simple**, for every investment type. Compounding notes reach the same economic
 * result by being re-based — the position is closed and reopened at the grown principal —
 * which is how AppFolio does it and how the imported principals are already shaped.
 * Compounding here as well would count the same interest twice.
 *
 * @param basis - From {@link resolveInterestBasis}.
 * @param principal - Starting principal. For reallocated notes this is the original
 *   principal (`accrual_basis_amount`), not principal plus transferred interest.
 * @param start - Investment date (UTC, date-only).
 * @param end - Valuation date (UTC, date-only). Returns 0 if before `start`.
 */
export function accrueInterest(
  basis: InterestBasis,
  principal: number,
  start: Date,
  end: Date,
): number {
  if (principal <= 0 || basis.annualRatePct <= 0) return 0;
  if (end.getTime() <= start.getTime()) return 0;
  return simpleAccrual(basis.annualRatePct, principal, start, end);
}

/**
 * The date on which a compounding note is due to be re-based, or `null` if it never
 * capitalizes.
 *
 * Always the **first** anniversary of the current position: re-basing closes this position
 * and opens a new one whose own `investment_date` starts the next cycle, so a single
 * position is only ever due once. A note left un-actioned past several anniversaries keeps
 * reporting the one it missed, and catches up a period at a time.
 *
 * @param basis - From {@link resolveInterestBasis}.
 * @param investmentDate - Start of the current position (UTC, date-only).
 */
export function nextCapitalizationDate(
  basis: InterestBasis,
  investmentDate: Date,
): Date | null {
  if (basis.capitalization !== "annual") return null;
  return anniversaryUTC(investmentDate, 1);
}

/**
 * Whether a compounding note has passed its anniversary and is awaiting re-basing.
 * Surfaces the "due for capitalization" state without changing any balance.
 */
export function isCapitalizationDue(
  basis: InterestBasis,
  investmentDate: Date,
  asOf: Date,
): boolean {
  const due = nextCapitalizationDate(basis, investmentDate);
  return due != null && due.getTime() <= asOf.getTime();
}

/**
 * The principal a position would carry after re-basing: current principal plus the simple
 * interest earned up to the capitalization date.
 *
 * Imported principals re-based at source were
 * produced by AppFolio at a flat 365 and are stored verbatim; re-basing here uses the same
 * ACT/ACT basis as every other accrual, so a fresh capitalization of `100,000` at 15% over
 * the 2024-25 anniversary yields `115,029.42` rather than `115,041.10`. The historic values
 * are left untouched — they are the opening principal of a position, not a derived figure.
 */
export function reBasedPrincipal(
  basis: InterestBasis,
  principal: number,
  investmentDate: Date,
  capitalizationDate: Date,
): number {
  return principal + accrueInterest(basis, principal, investmentDate, capitalizationDate);
}

/**
 * Convenience wrapper for the common case: resolve the basis from the raw column values
 * and accrue in one call.
 */
export function accrueInterestForAllocation(
  investmentType: string | null | undefined,
  ratePct: number,
  principal: number,
  start: Date,
  end: Date,
): number {
  return accrueInterest(resolveInterestBasis(investmentType, ratePct), principal, start, end);
}
