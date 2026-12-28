import { describe, expect, it } from "vitest";
import { AllocationInvestmentTypeEnum as Type } from "@/lib/constants";
import {
  accrueInterest,
  isCapitalizationDue,
  nextCapitalizationDate,
  reBasedPrincipal,
  resolveInterestBasis,
} from "@/lib/interest-basis";
import { parseUTCDate } from "@/lib/utils";

const d = (iso: string) => parseUTCDate(iso)!;
const annual = resolveInterestBasis(Type.ANNUAL_INTEREST, 12);
const monthly = resolveInterestBasis(Type.MONTHLY_INTEREST, 1);
const compounded = resolveInterestBasis(Type.COMPOUNDED_INTEREST, 12);

/**
 * Independent ACT/ACT reference: walks the calendar one year at a time, so it cross-checks
 * the engine's closed-form expression instead of repeating it.
 */
function referenceAccrual(ratePct: number, principal: number, start: Date, end: Date): number {
  const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  let years = 0;
  let cursor = start.getTime();
  while (cursor < end.getTime()) {
    const year = new Date(cursor).getUTCFullYear();
    const segmentEnd = Math.min(Date.UTC(year + 1, 0, 1), end.getTime());
    years += (segmentEnd - cursor) / 86_400_000 / (isLeap(year) ? 366 : 365);
    cursor = segmentEnd;
  }
  return (ratePct / 100) * principal * years;
}

describe("resolveInterestBasis", () => {
  it.each([
    [Type.ANNUAL_INTEREST, 12, 12, "none"],
    [Type.MONTHLY_INTEREST, 1, 12, "none"],
    [Type.COMPOUNDED_INTEREST, 12, 12, "annual"],
    [Type.PROFIT_SPLIT, 25, 0, "none"],
  ])("%s at %d%% is %d%% a year, capitalizing: %s", (type, rate, annualRatePct, capitalization) => {
    expect(resolveInterestBasis(type, rate)).toEqual({ annualRatePct, capitalization });
  });

  it("treats unknown types as annual simple interest, not zero", () => {
    expect(resolveInterestBasis("something else", 12)).toEqual({ annualRatePct: 12, capitalization: "none" });
    expect(resolveInterestBasis(null, 12).annualRatePct).toBe(12);
  });

  it("ignores stray case and whitespace", () => {
    expect(resolveInterestBasis("  Monthly Interest ", 1).annualRatePct).toBe(12);
  });
});

describe("accrueInterest", () => {
  it("computes a hand-checked span: 60,000 at 12% for 73 of 365 days", () => {
    expect(accrueInterest(annual, 60_000, d("2025-01-01"), d("2025-03-15"))).toBeCloseTo(1_440, 6);
  });

  it.each(["2024-01-01", "2025-01-01"])("accrues exactly one year of interest from %s", (start) => {
    const end = `${Number(start.slice(0, 4)) + 1}-01-01`;
    expect(accrueInterest(annual, 100_000, d(start), d(end))).toBeCloseTo(12_000, 6);
  });

  it.each([
    ["2023-03-19", "2026-08-14"],
    ["2024-05-16", "2025-02-28"],
    ["2024-02-29", "2028-02-29"],
    ["2025-12-31", "2026-01-01"],
  ])("matches a year-by-year ACT/ACT walk from %s to %s", (start, end) => {
    expect(accrueInterest(annual, 80_000, d(start), d(end))).toBeCloseTo(
      referenceAccrual(12, 80_000, d(start), d(end)),
      6,
    );
  });

  it("does not over-count leap years the way a flat 365 would", () => {
    const [start, end] = [d("2023-07-01"), d("2025-07-01")];
    const flat365 = 0.12 * 100_000 * ((end.getTime() - start.getTime()) / 86_400_000 / 365);
    expect(flat365 - accrueInterest(annual, 100_000, start, end)).toBeCloseTo(12_000 / 365, 6);
  });

  it("accrues 1% a month the same as 12% a year", () => {
    const span = [50_000, d("2026-02-04"), d("2026-07-28")] as const;
    expect(accrueInterest(monthly, ...span)).toBeCloseTo(accrueInterest(annual, ...span), 6);
  });

  it("stays simple for compounding notes, even past the anniversary", () => {
    const span = [100_000, d("2024-01-01"), d("2026-01-01")] as const;
    expect(accrueInterest(compounded, ...span)).toBe(accrueInterest(annual, ...span));
  });

  it("is zero for a reversed span or no principal", () => {
    expect(accrueInterest(annual, 50_000, d("2026-07-28"), d("2026-02-04"))).toBe(0);
    expect(accrueInterest(annual, 0, d("2026-02-04"), d("2026-07-28"))).toBe(0);
  });
});

describe("re-basing", () => {
  it("folds a year of interest into principal", () => {
    expect(reBasedPrincipal(compounded, 100_000, d("2025-01-01"), d("2026-01-01"))).toBeCloseTo(112_000, 6);
  });

  it("is scheduled only for compounding notes", () => {
    expect(nextCapitalizationDate(annual, d("2025-01-01"))).toBeNull();
    expect(nextCapitalizationDate(monthly, d("2025-01-01"))).toBeNull();
    expect(nextCapitalizationDate(compounded, d("2025-03-30"))).toEqual(d("2026-03-30"));
  });

  it("clamps a 29 February start to 28 February", () => {
    expect(nextCapitalizationDate(compounded, d("2024-02-29"))).toEqual(d("2025-02-28"));
  });

  it("falls due on the anniversary, not before", () => {
    expect(isCapitalizationDue(compounded, d("2025-03-30"), d("2026-03-29"))).toBe(false);
    expect(isCapitalizationDue(compounded, d("2025-03-30"), d("2026-03-30"))).toBe(true);
  });
});
