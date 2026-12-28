import { afterAll, describe, expect, it } from "vitest";
import { formatDateOnly, formatDDMMYYYY, leadingIsoDateFromApi, parseDDMMYYYY } from "@/lib/utils";

/**
 * A Postgres DATE arrives as "2026-09-11", which `new Date()` reads as UTC midnight. Anywhere
 * west of Greenwich, local formatting then shows the previous day.
 */
const originalTz = process.env.TZ;
afterAll(() => {
  process.env.TZ = originalTz;
});

describe.each([
  "UTC",
  "Pacific/Midway",
  "America/Los_Angeles",
  "America/New_York",
  "Africa/Cairo",
  "Asia/Tokyo",
  "Pacific/Kiritimati",
])("in %s", (zone) => {
  it.each([
    ["2026-09-11", "Sep 11, 2026", "11/09/2026"],
    ["2026-09-11T00:00:00Z", "Sep 11, 2026", "11/09/2026"],
    ["2026-09-11T23:59:59-05:00", "Sep 11, 2026", "11/09/2026"],
    ["2026-12-31", "Dec 31, 2026", "31/12/2026"],
    ["2024-02-29", "Feb 29, 2024", "29/02/2024"],
  ])("%s keeps its calendar day", (input, display, ddmmyyyy) => {
    process.env.TZ = zone;
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);

    expect(formatDateOnly(input)).toBe(display);
    expect(formatDDMMYYYY(input)).toBe(ddmmyyyy);
    expect(leadingIsoDateFromApi(input)).toBe(input.slice(0, 10));
    expect(parseDDMMYYYY(ddmmyyyy)?.toISOString().slice(0, 10)).toBe(input.slice(0, 10));
  });
});
