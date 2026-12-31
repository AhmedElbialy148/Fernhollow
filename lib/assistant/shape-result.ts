/**
 * Prepares API responses for the model: removes what it must not see or cannot use, and caps
 * the size. Contact details are dropped because prompts leave our infrastructure.
 */
import { interestRatePeriodLabel } from "@/lib/constants";

const MAX_CHARS = 24_000;

const CONTACT_KEYS = new Set(["email", "display_email", "phone", "contact_info", "avatar"]);

/** Display-only or bookkeeping fields that would only cost tokens. */
const NOISE_KEYS = new Set([
  "color_bg",
  "color_text",
  "created_at",
  "updated_at",
  "manual_sorting",
  "sort_order",
  "uniqueValues",
]);

/**
 * States two allocation rules in the data so the model cannot get them wrong: some rates are
 * monthly, and the investor's term applies when the allocation has no maturity date.
 */
function explainAllocation(row: Record<string, unknown>): Record<string, unknown> {
  if (!("interest_rate_percentage" in row) || !("note_maturity_date" in row)) return row;
  const { interest_rate_percentage: rate, note_maturity_date: ownDate, ...rest } = row;
  const period = interestRatePeriodLabel(row.investment_type as string | null);
  const investor = row.investor_org as { note_expiration_date?: string | null } | null | undefined;
  return {
    ...rest,
    interest_rate: period === "n/a" ? "none, profit split" : `${rate}% ${period === "monthly" ? "per month" : "per year"}`,
    maturity_date: ownDate ?? investor?.note_expiration_date ?? null,
  };
}

function clean(value: unknown, dropKeys: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) return value.map((item) => clean(item, dropKeys));
  if (!value || typeof value !== "object") return value;

  // `address` is a property's address on a project, but a home address on a person.
  const isPerson = "email" in value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(explainAllocation(value as Record<string, unknown>))) {
    if (child === null || child === "" || dropKeys.has(key)) continue;
    if (CONTACT_KEYS.has(key) || NOISE_KEYS.has(key)) continue;
    if (isPerson && key === "address") continue;
    out[key] = clean(child, dropKeys);
  }
  return out;
}

/**
 * @param body - parsed JSON from an API route
 * @param dropKeys - extra keys this tool does not need, at any depth
 * @returns JSON text. Lists that are too long lose rows from the end and say so.
 */
export function shapeResult(body: unknown, dropKeys: readonly string[] = []): string {
  const cleaned = clean(body, new Set(dropKeys));
  const text = JSON.stringify(cleaned);
  if (text.length <= MAX_CHARS) return text;

  const { data, ...rest } = (cleaned ?? {}) as { data?: unknown };
  if (Array.isArray(data)) {
    const rows = [...data];
    while (rows.length > 0) {
      rows.length = Math.floor(rows.length * 0.75);
      const shortened = JSON.stringify({
        ...rest,
        data: rows,
        note: `Only the first ${rows.length} of ${data.length} rows on this page fit. Narrow the filters or use a smaller limit.`,
      });
      if (rows.length > 0 && shortened.length <= MAX_CHARS) return shortened;
    }
  }
  return JSON.stringify({ error: "The result is too large. Narrow the filters and try again." });
}
