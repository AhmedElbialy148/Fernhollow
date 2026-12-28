/**
 * Recovering each position's investment date from the AppFolio **Contributions** export.
 *
 * The Positions export has a `Debt Issuance Date` column but it is blank on every row. Import
 * used to paper over that by substituting the *project's* sale or purchase date, which answers
 * a different question: a note could come in dated well over a year early, overstating its
 * accrued interest several times over.
 *
 * Contributions carries the real date in `Effective Date`, and it reconciles with the source
 * system's own accrued balances.
 *
 * **Export it unfiltered.** AppFolio's Contributions report defaults to a date range that
 * silently truncates history. If coverage
 * drops sharply, suspect the filter before suspecting the data.
 */

import { parseCsvToRecords } from "./parse";
import { parseLooseDate, parseMoney } from "./dates-money";

/** Tolerance in dollars when matching a contribution amount to a position. */
const AMOUNT_TOLERANCE = 1;

/** How a position's date was arrived at, for import diagnostics. */
export type InvestmentDateSource =
  | "exact-amount"
  | "two-tranches"
  | "sole-remaining"
  | "unmatched";

export type ResolvedInvestmentDate = {
  /** `YYYY-MM-DD`, or null when no contribution row could be matched. */
  date: string | null;
  source: InvestmentDateSource;
};

type Tranche = { date: string; amount: number };

/** Group key. Both files spell the pair identically, so a trimmed lowercase join is enough. */
function groupKey(investment: string, entity: string): string {
  return `${investment.trim().toLowerCase()}||${entity.trim().toLowerCase()}`;
}

/**
 * Resolve an investment date for each position row, index-aligned with the input array.
 *
 * Index alignment rather than a lookup map is deliberate: two positions can share an
 * investment, an investor and an amount, and a keyed map would collapse them onto one
 * contribution. Working positionally lets each position consume its own tranche.
 *
 * Within a group, positions are matched largest-amount first — the large ones are the least
 * ambiguous, and letting them claim their tranche early stops a small position from taking
 * it. Three passes, narrowing:
 *   1. a single contribution equal to the position's amount
 *   2. two contributions summing to it (a position funded in two payments)
 *   3. the last unmatched position in a group sweeps whatever tranches are left
 *
 * When several tranches match, the **earliest** is the accrual start: interest runs from
 * when the first money went in.
 *
 * @param positionRows - Parsed Positions rows, junk already filtered.
 * @param contributionsCsv - Raw Contributions CSV text, or undefined when the snapshot
 *   predates the export. Undefined yields `unmatched` for every row rather than throwing.
 */
export function resolveInvestmentDates(
  positionRows: Record<string, string>[],
  contributionsCsv: string | undefined,
): ResolvedInvestmentDate[] {
  const resolved: ResolvedInvestmentDate[] = positionRows.map(() => ({
    date: null,
    source: "unmatched" as const,
  }));
  if (!contributionsCsv) return resolved;

  const pools = new Map<string, Tranche[]>();
  for (const row of parseCsvToRecords(contributionsCsv)) {
    const date = parseLooseDate(row["Effective Date"]) ?? parseLooseDate(row["Received Date"]);
    if (!date) continue;
    const key = groupKey(row["Investment"] ?? "", row["Investing Entity"] ?? "");
    const pool = pools.get(key) ?? [];
    pool.push({ date, amount: parseMoney(row["Amount"]) });
    pools.set(key, pool);
  }

  const positionsByGroup = new Map<string, number[]>();
  positionRows.forEach((row, index) => {
    const key = groupKey(row["Investment"] ?? "", row["Investing Entity"] ?? "");
    positionsByGroup.set(key, [...(positionsByGroup.get(key) ?? []), index]);
  });

  const amountOf = (row: Record<string, string>): number =>
    parseMoney(row["Contributed"]) || parseMoney(row["Committed"]);

  for (const [key, indices] of positionsByGroup) {
    const pool = pools.get(key);
    if (!pool || pool.length === 0) continue;

    const remaining = [...pool];
    const byAmountDesc = [...indices].sort((a, b) => amountOf(positionRows[b]!) - amountOf(positionRows[a]!));
    const claimed = new Set<number>();

    /** Record the match and drop the tranches from the pool so nothing is used twice. */
    function claim(index: number, tranches: Tranche[], source: InvestmentDateSource): void {
      for (const t of tranches) remaining.splice(remaining.indexOf(t), 1);
      resolved[index] = {
        date: tranches.map((t) => t.date).sort()[0] ?? null,
        source,
      };
      claimed.add(index);
    }

    for (const index of byAmountDesc) {
      const target = amountOf(positionRows[index]!);
      const hit = remaining.find((t) => Math.abs(t.amount - target) < AMOUNT_TOLERANCE);
      if (hit) claim(index, [hit], "exact-amount");
    }

    for (const index of byAmountDesc) {
      if (claimed.has(index)) continue;
      const target = amountOf(positionRows[index]!);
      let pair: Tranche[] | null = null;
      for (let i = 0; i < remaining.length && !pair; i++) {
        for (let j = i + 1; j < remaining.length && !pair; j++) {
          if (Math.abs(remaining[i]!.amount + remaining[j]!.amount - target) < AMOUNT_TOLERANCE) {
            pair = [remaining[i]!, remaining[j]!];
          }
        }
      }
      if (pair) claim(index, pair, "two-tranches");
    }

    const leftover = byAmountDesc.filter((i) => !claimed.has(i));
    if (leftover.length === 1 && remaining.length > 0) {
      claim(leftover[0]!, [...remaining], "sole-remaining");
    }
  }

  return resolved;
}
