/**
 * Backfill `allocations.investment_date` from the AppFolio Contributions export.
 *
 * Every allocation imported before 2026-08-14 carries the wrong date. The Positions export
 * leaves `Debt Issuance Date` blank on all 142 rows, so the importer substituted the
 * *project's* sale or purchase date — a different question, and years off. A note could
 * be dated more than a year early and show several times its real accrued interest.
 *
 * The Contributions export carries the real dates. This script matches each live allocation
 * to its contribution row and rewrites the date.
 *
 * Usage:
 *   npx tsx scripts/backfill-investment-dates.ts                  # dry run, prints the diff
 *   npx tsx scripts/backfill-investment-dates.ts --apply          # writes
 *   npx tsx scripts/backfill-investment-dates.ts --dir CSVs/2026-08-14
 *
 * Dry run is the default and touches nothing. Re-runnable: an allocation already holding the
 * resolved date is reported as unchanged and skipped.
 *
 * Requires .env with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.
 */

import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
import { createClient } from "@supabase/supabase-js";
import { resolveInvestmentDates } from "@/lib/csv-import/contributions";
import { parseMoney } from "@/lib/csv-import/dates-money";
import { accrueInterest, resolveInterestBasis } from "@/lib/interest-basis";
import { CSV_FILE_PREFIXES } from "@/lib/csv-import/constants";
import { findCsvFileByPrefix, resolveCsvSnapshotDir } from "@/lib/csv-import/locate";
import { parseCsvToRecordsFromFirstColumnHeader } from "@/lib/csv-import/parse";

/** Load .env without pulling in a dotenv dependency. Mirrors scripts/csv-import.ts. */
function loadEnvFile(path: string): void {
  let raw = "";
  try {
    raw = readFileSync(path, "utf-8");
  } catch {
    return;
  }
  for (const line of raw.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const [, k, vRaw] = m;
    if (process.env[k!]) continue;
    process.env[k!] = vRaw!.replace(/^['"]|['"]$/g, "");
  }
}
loadEnvFile(resolve(process.cwd(), ".env"));
loadEnvFile(resolve(process.cwd(), ".env.local"));

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const dirFlagIndex = args.indexOf("--dir");
const EXPLICIT_DIR = dirFlagIndex >= 0 ? args[dirFlagIndex + 1] : undefined;

/** Comparable form of an investor name: case, punctuation and spacing are all unreliable. */
function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** `"Ellis, Jordan"` -> `"jordanellis"`, so a Primary Contact can match an org name. */
function contactKey(contact: string): string {
  const [last, first] = contact.split(",").map((s) => s.trim());
  return first ? nameKey(`${first}${last}`) : nameKey(contact);
}

type AllocationRow = {
  id: string;
  allocation_amount: number | string;
  accrual_basis_amount: number | string | null;
  interest_rate_percentage: number | string;
  investment_type: string | null;
  investment_date: string | null;
  org: { name: string } | { name: string }[] | null;
};

/** PostgREST types a to-one embed as an array even though it returns an object. */
function firstOf<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

async function main(): Promise<void> {
  // Only Positions and Contributions are needed, so the folder does not have to be a
  // complete import snapshot.
  const dir = resolveCsvSnapshotDir(EXPLICIT_DIR);
  const positionsFile = findCsvFileByPrefix(dir, CSV_FILE_PREFIXES.positions);
  const contributionsFile = findCsvFileByPrefix(dir, CSV_FILE_PREFIXES.contributions);
  if (!positionsFile) {
    console.error(`No Positions CSV in ${dir}.`);
    process.exit(1);
  }
  if (!contributionsFile) {
    console.error(
      `No Contributions CSV in ${dir}. Export it from AppFolio with the date filter cleared ` +
        "— the default range truncates history and drops about a quarter of the positions.",
    );
    process.exit(1);
  }
  console.log(`snapshot: ${dir}`);

  const { records: positionRows } = parseCsvToRecordsFromFirstColumnHeader(
    readFileSync(positionsFile, "utf-8"),
    "Investment",
  );
  const resolved = resolveInvestmentDates(
    positionRows,
    readFileSync(contributionsFile, "utf-8"),
  );

  /**
   * Positions is the bridge between the CSVs and the database: it is the only file naming
   * both the `Investing Entity` (which Contributions keys on) and the `Primary Contact`
   * (which our org names sometimes match instead — "Jordan Ellis" for
   * "Example IRA Custodian, LLC FBO Jordan Ellis IRA #0000000").
   */
  type Candidate = { amounts: number[]; date: string; keys: Set<string>; taken: boolean };
  const candidates: Candidate[] = [];
  positionRows.forEach((p, i) => {
    const date = resolved[i]?.date;
    if (!date) return;
    // Committed and Contributed diverge on a few positions (one entity holds 100,000.00
    // committed against 200,000.00 contributed). The importer stores `Committed || Contributed`,
    // so accept either rather than guessing which one a given allocation was built from.
    const amounts = [parseMoney(p["Committed"]), parseMoney(p["Contributed"])].filter((n) => n > 0);
    if (amounts.length === 0) return;
    const keys = new Set([nameKey(p["Investing Entity"] ?? "")]);
    if (p["Primary Contact"]) keys.add(contactKey(p["Primary Contact"]));
    candidates.push({ amounts, date, keys, taken: false });
  });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
  );
  const { data, error } = await supabase
    .from("allocations")
    .select(
      "id, allocation_amount, accrual_basis_amount, interest_rate_percentage, investment_type, investment_date, org:orgs(name)",
    )
    .limit(2000);
  if (error) throw new Error(`allocations.select failed: ${error.message}`);

  const allocations = (data ?? []) as unknown as AllocationRow[];
  // Largest first: big amounts are the least ambiguous, so they claim their candidate before
  // a smaller allocation can take it.
  allocations.sort((a, b) => Number(b.allocation_amount) - Number(a.allocation_amount));

  const asOf = new Date();
  const updates: {
    id: string;
    org: string;
    amount: number;
    from: string | null;
    to: string;
    interestBefore: number;
    interestAfter: number;
  }[] = [];
  const unchanged: string[] = [];
  const unmatched: { org: string; amount: number; current: string | null }[] = [];

  for (const a of allocations) {
    const org = firstOf(a.org)?.name ?? "";
    const amount = Number(a.allocation_amount);
    const key = nameKey(org);
    const hit = candidates.find(
      (c) => !c.taken && c.keys.has(key) && c.amounts.some((n) => Math.abs(n - amount) < 1),
    );
    if (!hit) {
      unmatched.push({ org, amount, current: a.investment_date });
      continue;
    }
    hit.taken = true;

    if (a.investment_date === hit.date) {
      unchanged.push(org);
      continue;
    }

    const basis = resolveInterestBasis(a.investment_type, Number(a.interest_rate_percentage));
    const principal = Number(a.accrual_basis_amount ?? a.allocation_amount);
    updates.push({
      id: a.id,
      org,
      amount,
      from: a.investment_date,
      to: hit.date,
      interestBefore: a.investment_date
        ? accrueInterest(basis, principal, new Date(`${a.investment_date}T00:00:00Z`), asOf)
        : 0,
      interestAfter: accrueInterest(basis, principal, new Date(`${hit.date}T00:00:00Z`), asOf),
    });
  }

  console.log(
    `\nallocations: ${allocations.length}   to update: ${updates.length}   already correct: ${unchanged.length}   unmatched: ${unmatched.length}`,
  );

  console.log("\n── proposed changes, largest interest correction first ──");
  console.log(
    "investor".padEnd(34) +
      "amount".padStart(11) +
      "  from        to           " +
      "interest now".padStart(14) +
      "corrected".padStart(13) +
      "delta".padStart(13),
  );
  for (const u of [...updates].sort(
    (x, y) => Math.abs(y.interestAfter - y.interestBefore) - Math.abs(x.interestAfter - x.interestBefore),
  )) {
    console.log(
      u.org.slice(0, 32).padEnd(34) +
        u.amount.toFixed(0).padStart(11) +
        `  ${u.from ?? "(none)   "}  ${u.to}   ` +
        u.interestBefore.toFixed(2).padStart(14) +
        u.interestAfter.toFixed(2).padStart(13) +
        (u.interestAfter - u.interestBefore).toFixed(2).padStart(13),
    );
  }

  const before = updates.reduce((s, u) => s + u.interestBefore, 0);
  const after = updates.reduce((s, u) => s + u.interestAfter, 0);
  console.log(
    `\naccrued interest on the affected rows: ${before.toFixed(2)} -> ${after.toFixed(2)}  (${(after - before).toFixed(2)})`,
  );

  if (unmatched.length > 0) {
    console.log("\n── unmatched, left untouched ──");
    for (const u of unmatched) {
      console.log(
        `   ${u.org.slice(0, 34).padEnd(36)} ${u.amount.toFixed(0).padStart(11)}  keeping ${u.current ?? "(none)"}`,
      );
    }
  }

  if (!APPLY) {
    console.log("\nDRY RUN — nothing written. Re-run with --apply to commit these changes.");
    return;
  }

  // Written before the first update, so a mistake is undoable even if the run dies midway.
  const rollbackPath = resolve(process.cwd(), `investment-date-rollback-${Date.now()}.json`);
  writeFileSync(
    rollbackPath,
    JSON.stringify(
      updates.map((u) => ({ id: u.id, org: u.org, amount: u.amount, investment_date: u.from })),
      null,
      2,
    ),
  );
  console.log(`\nrollback written to ${rollbackPath}`);

  console.log(`applying ${updates.length} update(s)…`);
  let ok = 0;
  let failed = 0;
  for (const u of updates) {
    const { error: uErr } = await supabase
      .from("allocations")
      .update({ investment_date: u.to })
      .eq("id", u.id);
    if (uErr) {
      failed++;
      console.error(`   FAILED ${u.org} ${u.amount}: ${uErr.message}`);
    } else ok++;
  }
  console.log(`\napplied: ${ok}   failed: ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
