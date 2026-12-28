import { describe, expect, it } from "vitest";
import {
  computeAllocationDistribution,
  effectiveMaturityDate,
  type AllocationForDistribution,
} from "@/lib/monthly-distributions";
import { parseUTCDate } from "@/lib/utils";

const d = (iso: string) => parseUTCDate(iso)!;

/** 100,000 at 12% from 1 January 2025: a 31-day month accrues 1,019.18. */
function note(overrides: Partial<AllocationForDistribution> = {}): AllocationForDistribution {
  return {
    allocation_amount: 100_000,
    interest_rate_percentage: 12,
    investment_type: "annual interest",
    investment_date: "2025-01-01",
    note_maturity_date: null,
    status: "active",
    inactive_date: null,
    payment_term: "monthly",
    transactions: [],
    ...overrides,
  };
}
const perDay = 12_000 / 365;

describe("monthly payment term", () => {
  it("pays closed months automatically and leaves only the open month due", () => {
    const result = computeAllocationDistribution(note(), d("2025-03-11"));

    expect(result.months.map((m) => m.label)).toEqual(["2025-01", "2025-02", "2025-03"]);
    expect(result.months.map((m) => m.isCurrent)).toEqual([false, false, true]);
    expect(result.paidToDate).toBeCloseTo(perDay * 59, 6);
    expect(result.amountDue).toBeCloseTo(perDay * 10, 6);
  });

  it("loses no days at month boundaries: the months add up to the total accrual", () => {
    const result = computeAllocationDistribution(note({ investment_date: "2024-01-17" }), d("2025-03-11"));
    const total = result.months.reduce((sum, m) => sum + m.accrual, 0);
    expect(total).toBeCloseTo(result.accruedInterest, 6);
  });

  it("absorbs an advance across later months before paying again", () => {
    const transactions = [{ amount: 1_500, transfer_date: "2025-01-15" }];
    const result = computeAllocationDistribution(note({ transactions }), d("2025-03-11"));
    const [january, february] = result.months;

    expect(january!.virtualAutoPayment).toBe(0);
    expect(january!.toBeCoveredEnd).toBeCloseTo(1_500 - perDay * 31, 6);
    expect(february!.absorbed).toBeCloseTo(january!.toBeCoveredEnd, 6);
    // The advance changes who paid what and when, never the total paid for closed months.
    expect(result.paidToDate).toBeCloseTo(perDay * 59, 6);
  });

  it("never reports a negative amount due when the advance exceeds the accrual", () => {
    const transactions = [{ amount: 5_000, transfer_date: "2025-03-05" }];
    const result = computeAllocationDistribution(note({ transactions }), d("2025-03-11"));
    expect(result.amountDue).toBe(0);
    expect(result.toBeCovered).toBeCloseTo(5_000 - perDay * 10, 6);
  });
});

describe("payment term", () => {
  it.each(["annual interest", "monthly interest", "compounded interest"])(
    "never changes how much interest accrues (%s)",
    (investment_type) => {
      const accrued = ["monthly", "annually", "at maturity"].map(
        (payment_term) =>
          computeAllocationDistribution(note({ investment_type, payment_term }), d("2026-08-14")).accruedInterest,
      );
      expect(new Set(accrued).size).toBe(1);
      expect(accrued[0]).toBeGreaterThan(0);
    },
  );

  it("treats an at-maturity note as settled once it matures", () => {
    const allocation = note({ payment_term: "at maturity", note_maturity_date: "2026-01-01" });
    expect(computeAllocationDistribution(allocation, d("2025-12-31")).amountDue).toBeCloseTo(perDay * 364, 6);
    expect(computeAllocationDistribution(allocation, d("2026-01-01"))).toMatchObject({ amountDue: 0 });
  });
});

describe("maturity", () => {
  it("prefers the allocation's own date over the investor's term", () => {
    const investor_note_expiration_date = "2026-06-30";
    expect(effectiveMaturityDate(note({ investor_note_expiration_date }))).toBe("2026-06-30");
    expect(
      effectiveMaturityDate(note({ investor_note_expiration_date, note_maturity_date: "2025-06-30" })),
    ).toBe("2025-06-30");
  });

  it("stops accrual at the investor's term when the allocation has no date", () => {
    const capped = note({ payment_term: "annually", investor_note_expiration_date: "2025-07-01" });
    expect(computeAllocationDistribution(capped, d("2026-08-14")).accruedInterest).toBeCloseTo(perDay * 181, 6);
  });
});

describe("reallocated notes", () => {
  it("earn on the original principal, never on transferred interest", () => {
    const asOf = d("2025-07-01");
    const moved = computeAllocationDistribution(
      note({ allocation_amount: 105_000, accrual_basis_amount: 100_000 }),
      asOf,
    );
    expect(moved.accruedInterest).toBeCloseTo(computeAllocationDistribution(note(), asOf).accruedInterest, 6);
  });
});

it("returns an empty result for a note with no investment date", () => {
  expect(computeAllocationDistribution(note({ investment_date: null }), d("2025-07-01"))).toMatchObject({
    accruedInterest: 0,
    months: [],
  });
});
