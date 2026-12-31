import { describe, expect, it } from "vitest";
import {
  matchesRawAllocation,
  rawToExpirationRow,
  type FacetsSearchParams,
  type RawAllocationForFacets,
} from "@/lib/allocations-facets-report";

const allocation = (note_maturity_date: string | null, note_expiration_date: string | null) =>
  ({ id: "a", note_maturity_date, investor_org: { name: "Alder Trust", note_expiration_date } }) as RawAllocationForFacets;

const january = { expiration_date_start: "2027-01-01", expiration_date_end: "2027-01-31" } as FacetsSearchParams;

describe("note expirations date filter", () => {
  it.each([
    ["the investor's date when the allocation has none", null, "2027-01-05", true],
    ["the allocation's own date first", "2027-04-15", "2027-01-05", false],
    ["no note without any date", null, null, false],
  ])("uses %s", (_rule, own, investors, expected) => {
    const row = allocation(own, investors);
    expect(matchesRawAllocation(row, january)).toBe(expected);
    expect(rawToExpirationRow(row, new Date()).expiration_date).toBe(own ?? investors);
  });
});
