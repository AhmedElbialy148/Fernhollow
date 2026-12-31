/**
 * Read-only analysis of a CSV bundle — what an import *would* do.
 *
 * Pure and in-memory: no Supabase client, no writes, no env vars. It re-uses the same
 * row filters and address matcher as `ingestCsvBundle` so its predictions track the real
 * import, and exists because the import wipes the database before it discovers that (say)
 * a third of the Positions rows match no project.
 *
 * Consumed by `npm run csv:import -- --dry-run`.
 */

import {
  JOB_BOARD_SECTION_COLUMN_HEADER,
  JOB_BOARD_UNCATEGORIZED_SECTION_NAME,
} from "./constants";
import { matchAddressStringToMap, normalizeAddressKey } from "./address-match";
import { parseMoney } from "./dates-money";
import {
  addTitleCompanyNamesFromRow,
  collectJobBoardColumnWarnings,
  isJunkPositionsRow,
  normalizeEntityKey,
  pickJobBoardTitleCompanyName,
  shouldUseJobBoardRow,
  splitInvestmentAddressAndCompany,
  type CsvImportBundle,
} from "./ingest";
import {
  parseCsvToRecords,
  parseCsvToRecordsFromFirstColumnHeader,
  parseCsvToRecordsWithDuplicateHeaders,
} from "./parse";

/** How many unmatched addresses to list individually before collapsing to a count. */
const UNMATCHED_SAMPLE_LIMIT = 25;

export type CsvImportAnalysis = {
  warnings: string[];
  jobBoard: {
    totalRows: number;
    projectRows: number;
    statusNames: string[];
    ownerCompanies: number;
    rowsUsingUnknownCompany: number;
    lenders: number;
    titleCompanies: number;
    /** Addresses that normalize to a key another row already claimed — the later row wins. */
    duplicateAddressKeys: string[];
  };
  investingEntities: {
    totalRows: number;
    orgsToCreate: number;
    skippedBlank: number;
    skippedTest: number;
    /** Distinct emails — one auth user each, however many entities share the address. */
    authUsersToCreate: number;
    /** Rows carrying an email, i.e. org memberships. Exceeds `authUsersToCreate` when emails repeat. */
    rowsWithEmail: number;
    withContactNoEmail: number;
  };
  activeInvestments: {
    totalRows: number;
    matched: number;
    unmatched: string[];
  };
  positions: {
    headerRowIndex: number;
    dataRows: number;
    junkRows: number;
    missingInvestmentOrEntity: number;
    zeroAmount: number;
    matched: number;
    unmatched: string[];
    /** Investing Entities present in Positions but absent from File 1 — auto-created at import. */
    entitiesNotInFile1: string[];
  };
  contacts: {
    totalRows: number;
    withEmail: number;
  };
};

/**
 * Build the address → address-key map the importer would build from Job Board rows,
 * recording keys claimed more than once.
 */
function buildJobBoardAddressMap(jobRows: Record<string, string>[]): {
  map: Map<string, string>;
  duplicates: string[];
} {
  const map = new Map<string, string>();
  const duplicates: string[] = [];
  for (const row of jobRows) {
    const name = (row.Name ?? "").trim();
    const key = normalizeAddressKey(name);
    if (map.has(key)) duplicates.push(name);
    map.set(key, name);
  }
  return { map, duplicates };
}

/**
 * Why this bundle must not be imported, or null when it is usable. Call it before the wipe:
 * a wrong or empty file would otherwise delete everything and put nothing back.
 */
export function findCsvBundleProblem(bundle: CsvImportBundle): string | null {
  const { jobBoard, investingEntities, positions } = analyzeCsvBundle(bundle);
  if (jobBoard.projectRows === 0) return "The Job Board file has no usable projects.";
  if (investingEntities.orgsToCreate === 0) return "The Investing Entities file has no usable investors.";
  if (positions.matched === 0) return "No row in the Positions file matches a project in the Job Board file.";
  return null;
}

/** Analyze a bundle without touching the database. Never throws on bad data — it reports it. */
export function analyzeCsvBundle(bundle: CsvImportBundle): CsvImportAnalysis {
  const warnings: string[] = [];

  // ─── Job Board ───────────────────────────────────────────────────────
  const jobBoardRecords = parseCsvToRecordsWithDuplicateHeaders(bundle.jobBoardCsv);
  const jobRows = jobBoardRecords.filter(shouldUseJobBoardRow);
  warnings.push(...collectJobBoardColumnWarnings(jobBoardRecords));

  const statusNames = new Set<string>();
  const owners = new Set<string>();
  const lenders = new Set<string>();
  const titleCompanies = new Set<string>();
  let rowsUsingUnknownCompany = 0;
  for (const row of jobRows) {
    const section = (row[JOB_BOARD_SECTION_COLUMN_HEADER] ?? "").trim();
    statusNames.add(section || JOB_BOARD_UNCATEGORIZED_SECTION_NAME);
    const owner = (row.Owner ?? "").trim();
    if (owner) owners.add(normalizeEntityKey(owner));
    else rowsUsingUnknownCompany++;
    const lender = (row.Lender ?? "").trim();
    if (lender) lenders.add(normalizeEntityKey(lender));
    if (pickJobBoardTitleCompanyName(row)) addTitleCompanyNamesFromRow(row, titleCompanies);
  }
  const { map: addressMap, duplicates: duplicateAddressKeys } = buildJobBoardAddressMap(jobRows);

  // ─── File 1: Investing entities ──────────────────────────────────────
  const entityRows = parseCsvToRecords(bundle.investingEntitiesCsv);
  const knownEntityKeys = new Set<string>();
  let skippedBlank = 0;
  let skippedTest = 0;
  let rowsWithEmail = 0;
  let withContactNoEmail = 0;
  // Deduped: `ingestCsvBundle` keeps an email → user map, so entities sharing a contact's
  // address (common with IRA custodians) yield one user and several org memberships.
  const distinctEmails = new Set<string>();
  for (const row of entityRows) {
    const orgName = (row["Investing Entity"] ?? "").trim();
    if (!orgName) {
      skippedBlank++;
      continue;
    }
    if (orgName.toLowerCase().includes("test")) {
      skippedTest++;
      continue;
    }
    knownEntityKeys.add(normalizeEntityKey(orgName));
    const email = (row.Email ?? "").trim().toLowerCase();
    if (email) {
      rowsWithEmail++;
      distinctEmails.add(email);
    } else if ((row["Primary Contact"] ?? "").trim()) {
      withContactNoEmail++;
    }
  }

  // ─── File 2: Active investments ──────────────────────────────────────
  const activeRows = parseCsvToRecords(bundle.activeInvestmentsCsv);
  let activeMatched = 0;
  const activeUnmatched: string[] = [];
  for (const row of activeRows) {
    const investment = (row.Investment ?? "").trim();
    if (!investment) continue;
    const { address } = splitInvestmentAddressAndCompany(investment);
    if (matchAddressStringToMap(address, addressMap)) activeMatched++;
    else activeUnmatched.push(address);
  }

  // ─── File 3: Positions ───────────────────────────────────────────────
  const { records: positionRecordsRaw, headerRowIndex } = parseCsvToRecordsFromFirstColumnHeader(
    bundle.positionsCsv,
    "Investment",
  );
  const positionRows = positionRecordsRaw.filter((r) => !isJunkPositionsRow(r));
  let missingInvestmentOrEntity = 0;
  let zeroAmount = 0;
  let positionsMatched = 0;
  const positionsUnmatched: string[] = [];
  const entitiesNotInFile1 = new Set<string>();
  for (const row of positionRows) {
    const investment = (row.Investment ?? "").trim();
    const entityName = (row["Investing Entity"] ?? "").trim();
    if (!investment || !entityName) {
      missingInvestmentOrEntity++;
      continue;
    }
    const { address } = splitInvestmentAddressAndCompany(investment);
    const matched =
      matchAddressStringToMap(address, addressMap) ?? addressMap.get(normalizeAddressKey(address));
    if (!matched) {
      positionsUnmatched.push(address);
      continue;
    }
    if (!knownEntityKeys.has(normalizeEntityKey(entityName))) entitiesNotInFile1.add(entityName);
    if ((parseMoney(row.Committed) || parseMoney(row.Contributed)) <= 0) {
      zeroAmount++;
      continue;
    }
    positionsMatched++;
  }

  // ─── File 6: Contacts ────────────────────────────────────────────────
  const contactRows = parseCsvToRecords(bundle.contactsCsv);
  const contactsWithEmail = contactRows.filter((r) => (r.Email ?? "").trim()).length;

  return {
    warnings,
    jobBoard: {
      totalRows: jobBoardRecords.length,
      projectRows: jobRows.length,
      statusNames: [...statusNames].sort((a, b) => a.localeCompare(b)),
      ownerCompanies: owners.size,
      rowsUsingUnknownCompany,
      lenders: lenders.size,
      titleCompanies: titleCompanies.size,
      duplicateAddressKeys,
    },
    investingEntities: {
      totalRows: entityRows.length,
      orgsToCreate: knownEntityKeys.size,
      skippedBlank,
      skippedTest,
      authUsersToCreate: distinctEmails.size,
      rowsWithEmail,
      withContactNoEmail,
    },
    activeInvestments: {
      totalRows: activeRows.length,
      matched: activeMatched,
      unmatched: activeUnmatched,
    },
    positions: {
      headerRowIndex,
      dataRows: positionRows.length,
      junkRows: positionRecordsRaw.length - positionRows.length,
      missingInvestmentOrEntity,
      zeroAmount,
      matched: positionsMatched,
      unmatched: positionsUnmatched,
      entitiesNotInFile1: [...entitiesNotInFile1],
    },
    contacts: {
      totalRows: contactRows.length,
      withEmail: contactsWithEmail,
    },
  };
}

/**
 * Render `list` as indented bullets, collapsing repeats to `(xN)` and truncating past
 * {@link UNMATCHED_SAMPLE_LIMIT}. Grouping matters: one fund-level investment can account
 * for 20 unmatched Positions rows, which reads as 20 separate problems if listed flat.
 */
function formatSample(list: string[]): string[] {
  const counts = new Map<string, number>();
  for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1);
  const distinct = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const lines = distinct
    .slice(0, UNMATCHED_SAMPLE_LIMIT)
    .map(([item, n]) => `      - ${item.slice(0, 90)}${n > 1 ? `  (x${n})` : ""}`);
  if (distinct.length > UNMATCHED_SAMPLE_LIMIT) {
    lines.push(`      … and ${distinct.length - UNMATCHED_SAMPLE_LIMIT} more distinct`);
  }
  return lines;
}

/** `"46 rows / 8 distinct"`, or just the count when every entry is unique. */
function countLabel(list: string[]): string {
  const distinct = new Set(list).size;
  return distinct === list.length ? String(list.length) : `${list.length} rows / ${distinct} distinct`;
}

/** Human-readable dry-run report for the terminal. */
export function formatCsvImportAnalysis(a: CsvImportAnalysis): string {
  const L: string[] = [];
  L.push("DRY RUN — nothing was wiped, nothing was written.");
  L.push("");

  L.push("Job Board (Asana) → projects");
  L.push(`  rows in file                 ${a.jobBoard.totalRows}`);
  L.push(`  rows that become projects    ${a.jobBoard.projectRows}`);
  L.push(`  project_statuses to create   ${a.jobBoard.statusNames.length}  [${a.jobBoard.statusNames.join(", ")}]`);
  L.push(`  companies from Owner         ${a.jobBoard.ownerCompanies}`);
  L.push(`  rows with no Owner           ${a.jobBoard.rowsUsingUnknownCompany}  → "Unknown Company"`);
  L.push(`  lenders / title companies    ${a.jobBoard.lenders} / ${a.jobBoard.titleCompanies}`);
  if (a.jobBoard.duplicateAddressKeys.length > 0) {
    L.push(`  ⚠ duplicate addresses        ${a.jobBoard.duplicateAddressKeys.length} (later row wins; allocations attach to it)`);
    L.push(...formatSample(a.jobBoard.duplicateAddressKeys));
  }
  L.push("");

  L.push("Investing Entities (File 1) → orgs + users");
  L.push(`  rows                         ${a.investingEntities.totalRows}`);
  L.push(`  orgs to create               ${a.investingEntities.orgsToCreate}`);
  L.push(`  skipped blank / "test"       ${a.investingEntities.skippedBlank} / ${a.investingEntities.skippedTest}`);
  L.push(`  auth users (distinct email)  ${a.investingEntities.authUsersToCreate}`);
  L.push(`  org memberships              ${a.investingEntities.rowsWithEmail + a.investingEntities.withContactNoEmail}  (${a.investingEntities.rowsWithEmail} with email, ${a.investingEntities.withContactNoEmail} contact-only)`);
  L.push("");

  L.push("Active Investments (File 2) → project date enrichment");
  L.push(`  rows                         ${a.activeInvestments.totalRows}`);
  L.push(`  matched to a project         ${a.activeInvestments.matched}`);
  L.push(`  unmatched                    ${countLabel(a.activeInvestments.unmatched)}`);
  if (a.activeInvestments.unmatched.length > 0) L.push(...formatSample(a.activeInvestments.unmatched));
  L.push("");

  L.push("Positions (File 3) → allocations");
  if (a.positions.headerRowIndex > 0) {
    L.push(`  preamble rows skipped        ${a.positions.headerRowIndex}`);
  }
  L.push(`  data rows / junk filtered    ${a.positions.dataRows} / ${a.positions.junkRows}`);
  L.push(`  allocations to create        ${a.positions.matched}`);
  L.push(`  skipped blank inv./entity    ${a.positions.missingInvestmentOrEntity}`);
  L.push(`  skipped zero amount          ${a.positions.zeroAmount}`);
  L.push(`  unmatched address            ${countLabel(a.positions.unmatched)}`);
  if (a.positions.unmatched.length > 0) L.push(...formatSample(a.positions.unmatched));
  if (a.positions.entitiesNotInFile1.length > 0) {
    L.push(`  entities not in File 1       ${a.positions.entitiesNotInFile1.length} (auto-created as investor orgs)`);
    L.push(...formatSample(a.positions.entitiesNotInFile1));
  }
  L.push("");

  L.push("Contacts (File 6) → user merge");
  L.push(`  rows / with email            ${a.contacts.totalRows} / ${a.contacts.withEmail}`);

  if (a.warnings.length > 0) {
    L.push("");
    L.push(`Warnings (${a.warnings.length}):`);
    for (const w of a.warnings) L.push(`  - ${w}`);
  }
  return L.join("\n");
}
