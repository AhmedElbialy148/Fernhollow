import { randomBytes, randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RoleEnum } from "@/lib/constants";
import { createUserWithOrgMembership } from "@/lib/utils-server";
import {
  CSV_IMPORT_PRESERVED_USER_IDS,
  JOB_BOARD_SECTION_COLUMN_HEADER,
  JOB_BOARD_UNCATEGORIZED_SECTION_NAME,
} from "./constants";
import { parseIsoDate, parseLooseDate, parseMoney } from "./dates-money";
import { parseMembership, parseOwnershipPercent } from "./membership";
import {
  parseCsvToRecords,
  parseCsvToRecordsFromFirstColumnHeader,
  parseCsvToRecordsWithDuplicateHeaders,
} from "./parse";
import { matchAddressStringToMap, normalizeAddressKey } from "./address-match";
import { resolveInvestmentDates } from "./contributions";
import { retryQuery } from "./retry";

const JOB_BOARD_DEBUG_PREFIX = "[csv-import:job-board]";
/** Cap lines returned in API + printed to server log (each skip/failure is one line). */
const JOB_BOARD_DEBUG_LOG_MAX = 400;

function pushJobBoardDebug(
  lines: string[],
  message: string,
  meta?: Record<string, unknown>,
): void {
  const line =
    meta && Object.keys(meta).length > 0
      ? `${JOB_BOARD_DEBUG_PREFIX} ${message} ${JSON.stringify(meta)}`
      : `${JOB_BOARD_DEBUG_PREFIX} ${message}`;
  if (lines.length < JOB_BOARD_DEBUG_LOG_MAX) {
    lines.push(line);
  }
  console.log(line);
}

export type CsvImportBundle = {
  investingEntitiesCsv: string;
  activeInvestmentsCsv: string;
  positionsCsv: string;
  jobBoardCsv: string;
  contactsCsv: string;
  /**
   * Optional. Supplies each allocation's `investment_date`, which Positions leaves blank.
   * Absent in snapshots before 2026-08-14; without it those dates import as null.
   * See `lib/csv-import/contributions.ts`.
   */
  contributionsCsv?: string;
};

export type CsvImportStats = {
  orgs: number;
  usersCreatedAuth: number;
  usersCreatedPublicOnly: number;
  orgMembers: number;
  companies: number;
  projects: number;
  lendersCreated: number;
  titleCompaniesCreated: number;
  /** Rows inserted into `project_statuses` from Job Board `Section/Column` (after wipe). */
  projectStatuses: number;
  allocations: number;
  /** Projects created from Job Board rows (no parent task; Owner and/or financials). */
  jobBoardProjectsCreated: number;
  /** Projects assigned to fallback company (no Owner or Owner not in map). */
  jobBoardProjectsWithUnknownCompany: number;
  /** `projects.insert` failed (constraint, FK, etc.). */
  jobBoardProjectInsertFailures: number;
  /** Projects enriched with Active Investments dates. */
  activeInvestmentsMatched: number;
  contactsMerged: number;
};

export type CsvImportResult = {
  ok: boolean;
  stats: CsvImportStats;
  warnings: string[];
  /** Plain-language summary of skipped rows, missing columns, and import gaps. */
  missingDataSummary: string;
  /** One line per Job Board skip/insert failure for debugging (also printed to server console). */
  debugLog?: string[];
  error?: string;
};

export type PositionImportDiagnostics = {
  dataRowsAfterHeader: number;
  junkRowsSkipped: number;
  skippedMissingInvestmentOrEntity: number;
  skippedNoMatchingProject: number;
  skippedZeroOrNegativeAmount: number;
  /** Positions left with no investment date at all; they import but accrue no interest. */
  missingInvestmentDate: number;
  /** Positions dated from the Contributions export rather than `Debt Issuance Date`. */
  investmentDateFromContributions: number;
  /** True when the snapshot had no Contributions CSV, so no date could be recovered. */
  contributionsCsvMissing: boolean;
  insertFailures: number;
  positionsHeaderFound: boolean;
  missingColumnHints: string[];
};

function genImportPassword(): string {
  return `Rv${randomBytes(18).toString("base64url")}1!a`;
}

export function normalizeEntityKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Job Board columns the importer reads, grouped by the destination field they feed.
 * Each entry lists every header accepted for that field; the export has changed header
 * names before (`Sale Date` → `Date Of Sale`), so alternates are tried in order.
 */
const JOB_BOARD_EXPECTED_COLUMNS: readonly { field: string; headers: readonly string[] }[] = [
  { field: "projects.address", headers: ["Name"] },
  { field: "projects.project_status_id", headers: [JOB_BOARD_SECTION_COLUMN_HEADER] },
  { field: "companies (from Owner)", headers: ["Owner"] },
  { field: "projects.lender_org_id", headers: ["Lender"] },
  { field: "projects.title_company_id", headers: ["Title Company", "Asigned Title Company"] },
  { field: "projects.purchase_price", headers: ["Purchase Price"] },
  { field: "projects.rehab_budget", headers: ["Rehab Budget"] },
  { field: "projects.after_repair_value", headers: ["ARV"] },
  { field: "projects.mortgage_amount", headers: ["Mortgage Amount", "Mortgage"] },
  { field: "projects.monthly_mortgage_payment", headers: ["Monthly Mortgage Payment", "Monthly Mortgage"] },
  { field: "projects.purchase_closing_date", headers: ["Closing Date", "Completion Date"] },
  { field: "projects.sale_date", headers: ["Sale Date", "Date Of Sale"] },
];

/**
 * Warn for each destination field whose source column is absent from the Job Board export.
 * Without this the importer reads a missing header as `""` and leaves the column null with
 * no signal — how `Mortgage Amount` and `Monthly Mortgage Payment` went unnoticed.
 */
export function collectJobBoardColumnWarnings(rows: Record<string, string>[]): string[] {
  const present = new Set(Object.keys(rows[0] ?? {}));
  if (present.size === 0) return [];
  const warnings: string[] = [];
  for (const { field, headers } of JOB_BOARD_EXPECTED_COLUMNS) {
    if (headers.some((h) => present.has(h))) continue;
    warnings.push(
      `Job Board CSV: no column found for ${field} (looked for: ${headers.join(", ")}). ` +
        "That field will be left empty for every project.",
    );
  }
  return warnings;
}

/**
 * Wipe deletes existing rows (`wipeDatabaseForCsvImport`); this inserts one row per distinct
 * `Section/Column` among rows that pass {@link shouldUseJobBoardRow}, plus
 * {@link JOB_BOARD_UNCATEGORIZED_SECTION_NAME} when any such row has an empty section.
 */
async function seedProjectStatusesFromJobBoardCsv(
  supabase: SupabaseClient,
  jobRows: Record<string, string>[],
  stats: CsvImportStats,
  debugLog: string[],
): Promise<
  | { ok: true; statusKeyToId: Map<string, string>; defaultProjectStatusId: string }
  | { ok: false; error: string; missingDataSummary: string }
> {
  const uniqueNames = new Set<string>();
  for (const row of jobRows) {
    const s = (row[JOB_BOARD_SECTION_COLUMN_HEADER] ?? "").trim();
    if (s) uniqueNames.add(s);
  }
  const needsUncategorized = jobRows.some(
    (r) => !(r[JOB_BOARD_SECTION_COLUMN_HEADER] ?? "").trim(),
  );
  if (needsUncategorized) uniqueNames.add(JOB_BOARD_UNCATEGORIZED_SECTION_NAME);

  if (uniqueNames.size === 0) {
    if (jobRows.length === 0) {
      return { ok: true, statusKeyToId: new Map(), defaultProjectStatusId: "" };
    }
    uniqueNames.add(JOB_BOARD_UNCATEGORIZED_SECTION_NAME);
  }

  let ordered = [...uniqueNames].sort((a, b) => a.localeCompare(b));
  if (ordered.includes(JOB_BOARD_UNCATEGORIZED_SECTION_NAME)) {
    ordered = [
      JOB_BOARD_UNCATEGORIZED_SECTION_NAME,
      ...ordered.filter((n) => n !== JOB_BOARD_UNCATEGORIZED_SECTION_NAME),
    ];
  }

  const insertRows = ordered.map((name, i) => ({
    name,
    sort_order: i,
    is_default: i === 0,
  }));

  const { data: inserted, error } = await retryQuery(
    "project_statuses.insert",
    () => supabase.from("project_statuses").insert(insertRows).select("id, name"),
    (m) => pushJobBoardDebug(debugLog, "retry", { message: m }),
  );

  if (error || !inserted?.length) {
    pushJobBoardDebug(debugLog, "project_statuses_seed_failed", {
      message: error?.message,
      code: (error as { code?: string })?.code,
    });
    return {
      ok: false,
      error: error?.message ?? "project_statuses insert failed",
      missingDataSummary: "Could not insert project statuses from Job Board Section/Column values.",
    };
  }

  stats.projectStatuses = inserted.length;
  const statusKeyToId = new Map<string, string>();
  for (const row of inserted) {
    const n = (row.name as string).trim();
    statusKeyToId.set(normalizeEntityKey(n), row.id as string);
  }

  pushJobBoardDebug(debugLog, "project_statuses_seeded", {
    count: inserted.length,
    names: ordered,
  });

  return { ok: true, statusKeyToId, defaultProjectStatusId: inserted[0]!.id as string };
}

/**
 * Split AppFolio's `Investment` column into address and operating company.
 *
 * Only `" / "` is treated as a separator, even though roughly a quarter of rows use
 * `" - "` instead (`"120 Example Avenue 1-6, Springfield, Florida - Example Construction, LLC"`).
 * That is deliberate: the Asana Job Board uses `" - "` as an *address component*
 * separator too (`"45 Sample Oaks Dr - Springfield - FL - 00000"`), so splitting on
 * it truncates real addresses. Measured against the 2026-05-25 snapshot, adding a
 * `" - "` split — naive or restricted to company-looking suffixes — changed the match
 * rate not at all (Positions 92/138, Active Investments 32/45 in all three variants):
 * {@link matchAddressStringToMap} already tolerates a trailing company name via
 * substring containment and zip/street-number-gated Jaccard. Don't "fix" this without
 * re-measuring.
 *
 * `companyName` is currently informational — both call sites use only `address`.
 */
export function splitInvestmentAddressAndCompany(investment: string): { address: string; companyName: string } {
  const s = investment.trim();
  const idx = s.lastIndexOf(" / ");
  if (idx >= 0) {
    return { address: s.slice(0, idx).trim(), companyName: s.slice(idx + 3).trim() };
  }
  return { address: s, companyName: "Unknown Company" };
}

/**
 * Sortable date for a Job Board row: when it sold, else when it closed/completed.
 * Returns `""` for undated rows so they sort to the bottom of a descending sort.
 */
function jobBoardOrderKey(row: Record<string, string>): string {
  return (
    parseLooseDate(row["Sale Date"]) ??
    parseLooseDate(row["Date Of Sale"]) ??
    parseLooseDate(row["Closing Date"]) ??
    parseLooseDate(row["Completion Date"]) ??
    ""
  );
}

export function isJunkPositionsRow(row: Record<string, string>): boolean {
  const inv = (row.Investment ?? "").trim();
  if (!inv || inv === "Investment") return true;
  if (inv.toLowerCase().includes("ownership and net equity")) return true;
  return false;
}

/** Fallback `companies` row when Job Board `Owner` is missing or does not match a seeded company. */
const UNKNOWN_COMPANY_NAME = "Unknown Company";

/**
 * Import a Job Board row as a project when it has no parent task, no completion date,
 * and at least one of: Owner, Rehab Budget, ARV, or Purchase Price
 * (any parsed value &gt; 0 for money fields).
 */
export function shouldUseJobBoardRow(row: Record<string, string>): boolean {
  const name = (row.Name ?? "").trim();
  if (!name) return false;
  if ((row["Completed At"] ?? "").trim()) return false;
  if ((row["Parent task"] ?? "").trim()) return false;
  const owner = (row.Owner ?? "").trim();
  const rehab = parseMoney(row["Rehab Budget"]);
  const arv = parseMoney(row.ARV);
  const purchase = parseMoney(row["Purchase Price"]);
  const hasSignal = Boolean(owner) || rehab > 0 || arv > 0 || purchase > 0;
  return hasSignal;
}

/**
 * Two `Title Company` headers in the export (e.g. cols S and AE): different values, never both on one row.
 * Assignment: first column (S), else second (AE), else `Asigned Title Company` typo.
 */
export function pickJobBoardTitleCompanyName(row: Record<string, string>): string {
  const colS = (row["Title Company"] ?? "").trim();
  if (colS) return colS;
  const colAe = (row["Title Company (2)"] ?? "").trim();
  if (colAe) return colAe;
  return (row["Asigned Title Company"] ?? "").trim();
}

/** Collect non-empty values from the two `Title Company` columns (S and AE) only — not `Asigned Title Company` (different semantics in the export). */
export function addTitleCompanyNamesFromRow(row: Record<string, string>, into: Set<string>): void {
  const s = (row["Title Company"] ?? "").trim();
  const ae = (row["Title Company (2)"] ?? "").trim();
  if (s) into.add(s);
  if (ae) into.add(ae);
}

export async function ingestCsvBundle(
  supabase: SupabaseClient,
  bundle: CsvImportBundle,
): Promise<CsvImportResult> {
  const warnings: string[] = [];
  const debugLog: string[] = [];
  /** Records each transient-error retry as a warning so a flaky run is visible in the report. */
  function noteRetry(message: string): void {
    warnings.push(message);
    console.warn(`[csv-import] ${message}`);
  }
  const stats: CsvImportStats = {
    orgs: 0,
    usersCreatedAuth: 0,
    usersCreatedPublicOnly: 0,
    orgMembers: 0,
    companies: 0,
    projects: 0,
    lendersCreated: 0,
    titleCompaniesCreated: 0,
    projectStatuses: 0,
    allocations: 0,
    jobBoardProjectsCreated: 0,
    jobBoardProjectsWithUnknownCompany: 0,
    jobBoardProjectInsertFailures: 0,
    activeInvestmentsMatched: 0,
    contactsMerged: 0,
  };

  const createdByUserId = CSV_IMPORT_PRESERVED_USER_IDS[0];
  if (!createdByUserId) {
    return {
      ok: false,
      stats,
      warnings,
      missingDataSummary: "Import did not run: no preserved user id is configured for created_by_user_id.",
      error: "No preserved user id configured for created_by_user_id.",
    };
  }

  const { data: adminRole, error: adminRoleErr } = await retryQuery(
    "roles.select",
    () => supabase.from("roles").select("id").eq("key", RoleEnum.ADMIN).single(),
    noteRetry,
  );
  if (adminRoleErr || !adminRole) {
    return {
      ok: false,
      stats,
      warnings,
      missingDataSummary: "Import did not run: admin role could not be loaded from the database.",
      error: "Admin role not found in database.",
    };
  }

  const jobBoardRecords = parseCsvToRecordsWithDuplicateHeaders(bundle.jobBoardCsv);
  const jobRows = jobBoardRecords.filter(shouldUseJobBoardRow);
  warnings.push(...collectJobBoardColumnWarnings(jobBoardRecords));

  const statusSeed = await seedProjectStatusesFromJobBoardCsv(supabase, jobRows, stats, debugLog);
  if (!statusSeed.ok) {
    return {
      ok: false,
      stats,
      warnings,
      debugLog,
      missingDataSummary: statusSeed.missingDataSummary,
      error: statusSeed.error,
    };
  }
  const { statusKeyToId, defaultProjectStatusId } = statusSeed;
  if (jobRows.length > 0 && (!defaultProjectStatusId || statusKeyToId.size === 0)) {
    return {
      ok: false,
      stats,
      warnings,
      debugLog,
      missingDataSummary: "Import did not run: Job Board project rows require at least one project status.",
      error: "project_statuses map empty after Job Board seed.",
    };
  }

  const entityRows = parseCsvToRecords(bundle.investingEntitiesCsv);
  const activeRows = parseCsvToRecords(bundle.activeInvestmentsCsv);
  const {
    records: positionRecordsRaw,
    headerRowIndex: positionsHeaderRowIndex,
  } = parseCsvToRecordsFromFirstColumnHeader(bundle.positionsCsv, "Investment");
  const positionRows = positionRecordsRaw.filter((r) => !isJunkPositionsRow(r));

  const positionKeys = Object.keys(positionRows[0] ?? {});
  const requiredPositionCols = ["Investment", "Investing Entity", "Committed", "Membership"] as const;
  const missingColumnHints = requiredPositionCols.filter((c) => !positionKeys.includes(c));
  if (missingColumnHints.length > 0) {
    warnings.push(
      `Positions CSV: missing expected columns: ${missingColumnHints.join(", ")}. ` +
        `Found columns (sample): ${positionKeys.slice(0, 12).join(", ")}${positionKeys.length > 12 ? "…" : ""}.`,
    );
  }
  if (positionsHeaderRowIndex > 0) {
    warnings.push(
      `Positions CSV: skipped ${positionsHeaderRowIndex} preamble row(s) before the \"Investment\" header row.`,
    );
  }

  const positionDiag: PositionImportDiagnostics = {
    dataRowsAfterHeader: positionRows.length,
    junkRowsSkipped: positionRecordsRaw.length - positionRows.length,
    skippedMissingInvestmentOrEntity: 0,
    skippedNoMatchingProject: 0,
    skippedZeroOrNegativeAmount: 0,
    missingInvestmentDate: 0,
    investmentDateFromContributions: 0,
    contributionsCsvMissing: !bundle.contributionsCsv,
    insertFailures: 0,
    positionsHeaderFound: positionKeys.includes("Investment"),
    missingColumnHints: [...missingColumnHints],
  };

  /**
   * Investment dates, index-aligned with `positionRows`. Resolved up front because the
   * matcher needs every position in a group at once to allocate tranches between them.
   */
  const investmentDates = resolveInvestmentDates(positionRows, bundle.contributionsCsv);
  if (!bundle.contributionsCsv) {
    warnings.push(
      "No Contributions CSV in this snapshot. Positions carry no Debt Issuance Date, so every " +
        "allocation will import with a blank investment_date and accrue no interest. Export " +
        "Contributions from AppFolio with no date filter and re-run.",
    );
  }

  const contactRows = parseCsvToRecords(bundle.contactsCsv);

  const companyNameToId = new Map<string, string>();
  const lenderNameToId = new Map<string, string>();
  const titleNameToId = new Map<string, string>();
  const addressKeyToProjectId = new Map<string, string>();

  const uniqueOwners = new Set<string>();
  const uniqueLenders = new Set<string>();
  const uniqueTitles = new Set<string>();
  for (const row of jobRows) {
    const o = (row.Owner ?? "").trim();
    if (o) uniqueOwners.add(o);
    const l = (row.Lender ?? "").trim();
    if (l) uniqueLenders.add(l);
    addTitleCompanyNamesFromRow(row, uniqueTitles);
  }

  for (const name of uniqueOwners) {
    const key = normalizeEntityKey(name);
    const trimmed = name.trim();
    const { data: existing } = await retryQuery(
      "companies.select",
      () => supabase.from("companies").select("id").eq("name", trimmed).maybeSingle(),
      noteRetry,
    );
    if (existing?.id) {
      companyNameToId.set(key, existing.id);
    } else {
      const { data: inserted, error: insErr } = await retryQuery(
        "companies.insert",
        () => supabase.from("companies").insert({ name: trimmed }).select("id").single(),
        noteRetry,
      );
      if (insErr || !inserted) {
        pushJobBoardDebug(debugLog, "company_seed_failed", {
          ownerKey: key,
          trimmed,
          message: insErr?.message,
          code: (insErr as { code?: string })?.code,
          hint: "Rows with this Owner will fail company_id lookup until fixed.",
        });
        warnings.push(`Job board Owner → company "${trimmed}": ${insErr?.message}`);
        continue;
      }
      companyNameToId.set(key, inserted.id as string);
      stats.companies++;
    }
  }

  for (const name of uniqueLenders) {
    const key = normalizeEntityKey(name);
    const trimmed = name.trim();
    const { data: org, error } = await retryQuery(
      "orgs.insert(lender)",
      () => supabase.from("orgs").insert({ name: trimmed, org_types: ["lender"] }).select("id").single(),
      noteRetry,
    );
    if (error || !org) {
      warnings.push(`Job board Lender "${trimmed}": ${error?.message}`);
      continue;
    }
    lenderNameToId.set(key, org.id as string);
    stats.lendersCreated++;
    stats.orgs++;
  }

  for (const name of uniqueTitles) {
    const key = normalizeEntityKey(name);
    const trimmed = name.trim();
    const { data: existingTc } = await retryQuery(
      "title_companies.select",
      () => supabase.from("title_companies").select("id").eq("name", trimmed).maybeSingle(),
      noteRetry,
    );
    if (existingTc?.id) {
      titleNameToId.set(key, existingTc.id);
      continue;
    }
    const { data: tc, error } = await retryQuery(
      "title_companies.insert",
      () => supabase.from("title_companies").insert({ name: trimmed }).select("id").single(),
      noteRetry,
    );
    if (error || !tc) {
      warnings.push(`Job board Title Company "${trimmed}": ${error?.message}`);
      continue;
    }
    titleNameToId.set(key, tc.id as string);
    stats.titleCompaniesCreated++;
  }

  const unknownCompanyKey = normalizeEntityKey(UNKNOWN_COMPANY_NAME);
  if (!companyNameToId.has(unknownCompanyKey)) {
    const { data: existingUnknown } = await retryQuery(
      "companies.select(unknown)",
      () => supabase.from("companies").select("id").eq("name", UNKNOWN_COMPANY_NAME).maybeSingle(),
      noteRetry,
    );
    if (existingUnknown?.id) {
      companyNameToId.set(unknownCompanyKey, existingUnknown.id);
    } else {
      const { data: insertedUnknown, error: unkErr } = await retryQuery(
        "companies.insert(unknown)",
        () => supabase.from("companies").insert({ name: UNKNOWN_COMPANY_NAME }).select("id").single(),
        noteRetry,
      );
      if (unkErr || !insertedUnknown) {
        pushJobBoardDebug(debugLog, "unknown_company_seed_failed", {
          message: unkErr?.message,
          code: (unkErr as { code?: string })?.code,
        });
        return {
          ok: false,
          stats,
          warnings,
          debugLog,
          missingDataSummary: `Could not create fallback company "${UNKNOWN_COMPANY_NAME}".`,
          error: unkErr?.message ?? "Unknown Company insert failed",
        };
      }
      companyNameToId.set(unknownCompanyKey, insertedUnknown.id as string);
      stats.companies++;
    }
  }

  // ─── Job Board property rows → projects ─────────────────────────────
  pushJobBoardDebug(debugLog, "start_job_board_projects", {
    jobBoardRowsAfterFilter: jobRows.length,
    filter:
      "empty Completed At; no Parent task; at least one of Owner / Rehab / ARV / Purchase Price; company from Owner or Unknown Company",
  });

  // Newest property first, so `manual_sorting` below lands each Kanban column in a
  // meaningful order. Without this every project takes the column default of 0, they all
  // tie, and the board renders in whatever order Postgres happens to return.
  // Mirrors scripts/reorder-project-board-by-date.sql, which fixes an existing board.
  jobRows.sort((a, b) => jobBoardOrderKey(b).localeCompare(jobBoardOrderKey(a)));

  /** Next free board position per status column. */
  const statusPositions = new Map<string, number>();

  for (let ri = 0; ri < jobRows.length; ri++) {
    const row = jobRows[ri]!;
    const name = (row.Name ?? "").trim();
    const taskId = (row["Task ID"] ?? "").trim();
    const ownerName = (row.Owner ?? "").trim();
    let companyId: string | undefined = ownerName
      ? companyNameToId.get(normalizeEntityKey(ownerName))
      : undefined;
    const usedUnknownCompany = !companyId;
    if (usedUnknownCompany) {
      companyId = companyNameToId.get(unknownCompanyKey);
      if (ownerName) {
        pushJobBoardDebug(debugLog, "assign_unknown_company_owner_not_in_map", {
          rowIndex1: ri + 1,
          taskId: taskId || null,
          ownerRaw: ownerName,
          ownerKey: normalizeEntityKey(ownerName),
          namePreview: name.slice(0, 100),
        });
      }
    }
    if (!companyId) {
      pushJobBoardDebug(debugLog, "fatal_missing_company_id", { rowIndex1: ri + 1, taskId });
      warnings.push(`Job board: internal error, no company id for row ${ri + 1}`);
      continue;
    }
    const lenderName = (row.Lender ?? "").trim();
    const titleName = pickJobBoardTitleCompanyName(row);
    const lenderOrgId = lenderName ? lenderNameToId.get(normalizeEntityKey(lenderName)) ?? null : null;
    const titleCompanyId = titleName ? titleNameToId.get(normalizeEntityKey(titleName)) ?? null : null;

    const purchase_price = parseMoney(row["Purchase Price"]);
    const rehab_budget = parseMoney(row["Rehab Budget"]);
    const after_repair_value = parseMoney(row.ARV);
    // `||` not `??`: a present-but-blank cell must fall through to the alternate header.
    const mortgage_amount = parseMoney(row["Mortgage Amount"]) || parseMoney(row["Mortgage"]);
    const monthly_mortgage_payment =
      parseMoney(row["Monthly Mortgage Payment"]) || parseMoney(row["Monthly Mortgage"]);
    const closingFromBoard =
      parseLooseDate(row["Closing Date"]) ?? parseLooseDate(row["Completion Date"]);
    const saleFromBoard =
      parseLooseDate(row["Sale Date"]) ?? parseLooseDate(row["Date Of Sale"]);

    const sectionColumnRaw = (row[JOB_BOARD_SECTION_COLUMN_HEADER] ?? "").trim();
    const statusKey = sectionColumnRaw
      ? normalizeEntityKey(sectionColumnRaw)
      : normalizeEntityKey(JOB_BOARD_UNCATEGORIZED_SECTION_NAME);
    const resolvedProjectStatusId = statusKeyToId.get(statusKey) ?? defaultProjectStatusId;
    if (!statusKeyToId.has(statusKey) && sectionColumnRaw) {
      pushJobBoardDebug(debugLog, "section_column_not_in_status_map", {
        rowIndex1: ri + 1,
        taskId: taskId || null,
        sectionColumn: sectionColumnRaw,
        namePreview: name.slice(0, 100),
      });
    }

    const boardPosition = statusPositions.get(resolvedProjectStatusId) ?? 0;
    statusPositions.set(resolvedProjectStatusId, boardPosition + 1);

    const insertPayload: Record<string, unknown> = {
      address: name,
      company_id: companyId,
      project_status_id: resolvedProjectStatusId,
      manual_sorting: boardPosition,
      lender_org_id: lenderOrgId,
      title_company_id: titleCompanyId,
      purchase_closing_date: closingFromBoard,
      sale_date: saleFromBoard,
      closing_date: saleFromBoard,
    };
    if (purchase_price > 0) insertPayload.purchase_price = purchase_price;
    if (rehab_budget > 0) insertPayload.rehab_budget = rehab_budget;
    if (after_repair_value > 0) insertPayload.after_repair_value = after_repair_value;
    if (mortgage_amount > 0) insertPayload.mortgage_amount = mortgage_amount;
    if (monthly_mortgage_payment > 0) insertPayload.monthly_mortgage_payment = monthly_mortgage_payment;

    const { data: project, error: pErr } = await retryQuery(
      "projects.insert",
      () => supabase.from("projects").insert(insertPayload).select("id").single(),
      noteRetry,
    );
    if (pErr || !project) {
      stats.jobBoardProjectInsertFailures++;
      pushJobBoardDebug(debugLog, "insert_failed", {
        rowIndex1: ri + 1,
        taskId: taskId || null,
        namePreview: name.slice(0, 120),
        message: pErr?.message ?? "no row returned",
        code: (pErr as { code?: string })?.code,
      });
      warnings.push(`Project from Job Board "${name}": ${pErr?.message}`);
      continue;
    }
    if (usedUnknownCompany) stats.jobBoardProjectsWithUnknownCompany++;
    stats.projects++;
    stats.jobBoardProjectsCreated++;
    addressKeyToProjectId.set(normalizeAddressKey(name), project.id as string);
  }

  pushJobBoardDebug(debugLog, "end_job_board_projects", {
    jobBoardRowsAfterFilter: jobRows.length,
    jobBoardProjectsCreated: stats.jobBoardProjectsCreated,
    jobBoardProjectsWithUnknownCompany: stats.jobBoardProjectsWithUnknownCompany,
    projectStatusesSeeded: stats.projectStatuses,
    insertFailures: stats.jobBoardProjectInsertFailures,
    expectedRoughly:
      "Each filtered row should yield one project attempt; failures logged as insertFailures.",
  });

  const entityNameToOrgId = new Map<string, string>();
  const emailToUserId = new Map<string, string>();

  /** Org id for `name`, creating it if absent. Returns null when creation fails — caller skips the row. */
  async function ensureInvestorOrg(name: string): Promise<string | null> {
    const key = normalizeEntityKey(name);
    const existing = entityNameToOrgId.get(key);
    if (existing) return existing;
    const { data: org, error } = await retryQuery(
      "orgs.insert(investor)",
      () => supabase.from("orgs").insert({ name: name.trim(), org_types: ["investor"] }).select("id").single(),
      noteRetry,
    );
    if (error || !org) {
      // Deliberately not fatal. This used to throw, which aborted the whole ingest —
      // after the wipe — on a single transient error. Skipping one allocation is
      // recoverable; stranding the database half-imported is not.
      warnings.push(`Failed to create investor org "${name}": ${error?.message}`);
      return null;
    }
    entityNameToOrgId.set(key, org.id);
    stats.orgs++;
    warnings.push(`Auto-created investor org not in File 1: ${name}`);
    return org.id;
  }

  // ─── File 1: Investing entities ─────────────────────────────────────
  for (const row of entityRows) {
    const orgName = (row["Investing Entity"] ?? "").trim();
    if (!orgName) continue;
    if (orgName.toLowerCase().includes("test")) continue;

    const { data: org, error: orgErr } = await retryQuery(
      "orgs.insert(file1)",
      () => supabase.from("orgs").insert({ name: orgName, org_types: ["investor"] }).select("id").single(),
      noteRetry,
    );
    if (orgErr || !org) {
      warnings.push(`Org insert failed (${orgName}): ${orgErr?.message}`);
      continue;
    }
    entityNameToOrgId.set(normalizeEntityKey(orgName), org.id);
    stats.orgs++;

    const email = (row.Email ?? "").trim().toLowerCase();
    const phone = (row.Phone ?? "").trim() || null;
    const contactName = (row["Primary Contact"] ?? "").trim() || null;

    if (email) {
      let userId = emailToUserId.get(email);
      let membershipAlreadyCreated = false;
      if (!userId) {
        const result = await createUserWithOrgMembership(
          {
            email,
            password: genImportPassword(),
            name: contactName,
            phone,
            role_id: adminRole.id,
            org_id: org.id,
          },
          supabase as any,
        );
        if (result.ok) {
          userId = result.user.id;
          emailToUserId.set(email, userId);
          stats.usersCreatedAuth++;
          membershipAlreadyCreated = true;
          stats.orgMembers++;
        } else if (result.status === 409) {
          const { data: u } = await retryQuery(
            "users.select(conflict)",
            () => supabase.from("users").select("id").eq("email", email).maybeSingle(),
            noteRetry,
          );
          if (u?.id) {
            userId = u.id;
            emailToUserId.set(email, u.id);
          }
        } else {
          warnings.push(`User for ${email}: ${!result.ok ? result.error : "unknown"}`);
          continue;
        }
        if (!userId) {
          warnings.push(`User for ${email}: could not resolve user id`);
          continue;
        }
      }
      if (userId && !membershipAlreadyCreated) {
        const { error: memErr } = await retryQuery(
          "org_members.insert",
          () =>
            supabase.from("org_members").insert({
              org_id: org.id,
              user_id: userId,
              role_id: adminRole.id,
            }),
          noteRetry,
        );
        if (memErr && !memErr.message.toLowerCase().includes("duplicate")) {
          warnings.push(`org_members ${orgName}: ${memErr.message}`);
        } else if (!memErr) stats.orgMembers++;
      }
    } else if (contactName) {
      const syntheticId = randomUUID();
      const { error: insErr } = await retryQuery(
        "users.insert(public-only)",
        () =>
          supabase.from("users").insert({
            id: syntheticId,
            email: null,
            name: contactName,
            phone,
          }),
        noteRetry,
      );
      if (insErr) {
        warnings.push(`Public user (no email) for ${orgName}: ${insErr.message}`);
      } else {
        stats.usersCreatedPublicOnly++;
        const { error: memErr } = await retryQuery(
          "org_members.insert(public-only)",
          () =>
            supabase.from("org_members").insert({
              org_id: org.id,
              user_id: syntheticId,
              role_id: adminRole.id,
            }),
          noteRetry,
        );
        if (memErr) warnings.push(`org_members ${orgName}: ${memErr.message}`);
        else stats.orgMembers++;
      }
    }
  }

  // ─── File 2: Active investments → enrich projects with dates ─────────
  for (const row of activeRows) {
    const investment = (row.Investment ?? "").trim();
    if (!investment) continue;

    const { address } = splitInvestmentAddressAndCompany(investment);
    const projectId = matchAddressStringToMap(address, addressKeyToProjectId);
    if (!projectId) continue;

    const startDate = parseIsoDate(row["Start Date"]);
    const endDate = parseIsoDate((row["End Date"] ?? "").trim());

    const updates: Record<string, unknown> = {};
    if (startDate) updates.purchase_closing_date = startDate;
    if (endDate) {
      updates.sale_date = endDate;
      updates.closing_date = endDate;
    }
    if (Object.keys(updates).length === 0) continue;

    const { error: updErr } = await retryQuery(
      "projects.update(dates)",
      () => supabase.from("projects").update(updates).eq("id", projectId),
      noteRetry,
    );
    if (updErr) {
      warnings.push(`Active Investments enrich "${address.slice(0, 80)}": ${updErr.message}`);
    } else {
      stats.activeInvestmentsMatched++;
    }
  }

  // ─── File 3: Positions → allocations ─────────────────────────────────
  for (const [positionIndex, row] of positionRows.entries()) {
    const investment = (row.Investment ?? "").trim();
    const entityName = (row["Investing Entity"] ?? "").trim();
    if (!investment || !entityName) {
      positionDiag.skippedMissingInvestmentOrEntity++;
      continue;
    }

    const { address } = splitInvestmentAddressAndCompany(investment);
    const projectId =
      matchAddressStringToMap(address, addressKeyToProjectId) ??
      addressKeyToProjectId.get(normalizeAddressKey(address));
    if (!projectId) {
      positionDiag.skippedNoMatchingProject++;
      warnings.push(`No project for allocation: ${investment.slice(0, 80)}`);
      continue;
    }

    const orgId = await ensureInvestorOrg(entityName);
    if (!orgId) {
      positionDiag.insertFailures++;
      continue;
    }
    const membership = parseMembership(row.Membership);
    const amount = parseMoney(row.Committed) || parseMoney(row.Contributed);
    if (amount <= 0) {
      positionDiag.skippedZeroOrNegativeAmount++;
      if (positionDiag.skippedZeroOrNegativeAmount <= 12) {
        warnings.push(
          `Skipped position (no positive Committed/Contributed): ${entityName} / ${investment.slice(0, 60)}`,
        );
      }
      continue;
    }

    const profit = parseOwnershipPercent(row.Ownership);
    const noteMat =
      parseIsoDate(row["Debt Expiration Date"]) ||
      parseIsoDate(row["End Date"]);

    const { data: projectRow } = await retryQuery(
      "projects.select(for-allocation)",
      () =>
        supabase
          .from("projects")
          .select("purchase_closing_date, sale_date, company_id")
          .eq("id", projectId)
          .single(),
      noteRetry,
    );

    /**
     * Only the investor's own issuance date is acceptable here.
     *
     * This used to fall back to the project's `sale_date` / `purchase_closing_date`, which
     * answers a different question — when the *property* transacted, not when the *investor*
     * put money in. `Debt Issuance Date` is blank on every row of the AppFolio export, so the
     * fallback fired universally and backdated notes by years. For example, a note
     * could be dated more than a year early and accrue
     * several times its real interest.
     *
     * The Contributions export is where the real date lives, matched per position by
     * `resolveInvestmentDates`. `Debt Issuance Date` still wins when populated — it is the
     * position's own field — but in practice it never is.
     *
     * Leaving it null is the safe failure: `validateAllocationCore` accrues nothing without
     * an investment date, so the gap is visible and correctable rather than silently wrong.
     */
    const contributionMatch = investmentDates[positionIndex];
    const investmentDate =
      parseIsoDate(row["Debt Issuance Date"]) ?? contributionMatch?.date ?? null;
    if (investmentDate && contributionMatch?.date === investmentDate) {
      positionDiag.investmentDateFromContributions++;
    }
    if (!investmentDate) {
      positionDiag.missingInvestmentDate++;
      warnings.push(
        `No investment date for allocation: ${investment.slice(0, 80)} — blank Debt Issuance Date and no matching Contributions row, so this note will accrue no interest until a date is entered.`,
      );
    }

    const { error: aErr } = await retryQuery(
      "allocations.insert",
      () =>
        supabase.from("allocations").insert({
          project_id: projectId,
          investor_org_id: orgId,
          created_by_user_id: createdByUserId,
          company_id: (projectRow?.company_id as string | null) ?? null,
          allocation_amount: amount,
          interest_rate_percentage: membership.interest_rate_percentage,
          investment_method: membership.investment_method,
          investment_type: membership.investment_type,
          profit_split_percentage: profit,
          payment_term: membership.payment_term,
          note_maturity_date: noteMat,
          investment_date: investmentDate,
          status: "active",
        }),
      noteRetry,
    );
    if (aErr) {
      positionDiag.insertFailures++;
      warnings.push(`Allocation ${entityName} / ${address}: ${aErr.message}`);
    } else stats.allocations++;
  }

  if (positionDiag.skippedZeroOrNegativeAmount > 12) {
    warnings.push(
      `… and ${positionDiag.skippedZeroOrNegativeAmount - 12} more positions skipped for zero or missing Committed/Contributed.`,
    );
  }

  // ─── File 6: Contacts → merge users by email ─────────────────────────
  for (const row of contactRows) {
    const email = (row.Email ?? "").trim().toLowerCase();
    if (!email) continue;
    const first = (row["First Name"] ?? "").trim();
    const last = (row["Last Name"] ?? "").trim();
    const display =
      [first, last].filter(Boolean).join(" ").trim() ||
      (row["Preferred Name"] ?? "").trim() ||
      null;
    const phone = (row.Phone ?? "").trim() || null;

    const { data: existing } = await retryQuery(
      "users.select(contact)",
      () => supabase.from("users").select("id").eq("email", email).maybeSingle(),
      noteRetry,
    );
    if (existing?.id) {
      const { error: uErr } = await retryQuery(
        "users.update(contact)",
        () =>
          supabase
            .from("users")
            .update({ name: display, phone: phone ?? undefined })
            .eq("id", existing.id),
        noteRetry,
      );
      if (!uErr) stats.contactsMerged++;
    }
  }

  return {
    ok: true,
    stats,
    warnings,
    missingDataSummary: buildMissingDataSummary(positionDiag, stats),
    debugLog,
  };
}

function buildMissingDataSummary(
  diag: PositionImportDiagnostics,
  stats: CsvImportStats,
): string {
  const lines: string[] = [];
  lines.push("CSV import — positions & data gaps");
  lines.push("");
  lines.push(
    `Job board → project_statuses: ${stats.projectStatuses} row(s) from Section/Column. ` +
      `Projects created: ${stats.jobBoardProjectsCreated} ` +
      `(${stats.jobBoardProjectsWithUnknownCompany} used fallback company "${UNKNOWN_COMPANY_NAME}"). ` +
      `Insert failures: ${stats.jobBoardProjectInsertFailures}. ` +
      `See response debugLog / server console [csv-import:job-board] for each row.`,
  );
  lines.push(
    `Active Investments → enrichment: ${stats.activeInvestmentsMatched} project(s) enriched with Start/End dates from File 2.`,
  );
  lines.push("");
  lines.push(
    `Positions (File 3): ${stats.allocations} allocation(s) saved. ` +
      `Parsed ${diag.dataRowsAfterHeader} data row(s) under the Investment header; ` +
      `${diag.junkRowsSkipped} row(s) filtered as non-data/junk.`,
  );
  if (diag.missingColumnHints.length > 0) {
    lines.push(
      `Expected Positions columns were not found: ${diag.missingColumnHints.join(", ")}. ` +
        "Fix headers or remove extra lines above the real header row.",
    );
  }
  if (!diag.positionsHeaderFound) {
    lines.push(
      'No "Investment" column was detected after parsing the Positions file. ' +
        "Allocations cannot be built without that column.",
    );
  }
  lines.push("");
  lines.push(`Skipped — blank Investment or Investing Entity: ${diag.skippedMissingInvestmentOrEntity}.`);
  lines.push(
    `Skipped — no matching Active Investment project for this address (File 2 vs File 3 mismatch): ${diag.skippedNoMatchingProject}.`,
  );
  lines.push(`Skipped — zero or unparsed Committed/Contributed amount: ${diag.skippedZeroOrNegativeAmount}.`);
  lines.push(
    `Investment dates recovered from the Contributions export: ${diag.investmentDateFromContributions}. ` +
      '"Debt Issuance Date" is blank on every AppFolio Positions row, so Contributions is the ' +
      "only source for these.",
  );
  if (diag.contributionsCsvMissing) {
    lines.push(
      "No Contributions CSV was supplied, so NO allocation has an investment date and none will " +
        "accrue interest. Export Contributions from AppFolio with the date filter cleared — the " +
        "default range truncates history and drops roughly a quarter of the positions.",
    );
  }
  if (diag.missingInvestmentDate > 0) {
    lines.push(
      `Imported without an investment date: ${diag.missingInvestmentDate}. ` +
        "These allocations accrue NO interest until a date is entered. Previously the importer " +
        "substituted the project's sale/purchase date, which silently backdated notes by years.",
    );
  }
  lines.push(`Allocation insert failures (see warnings): ${diag.insertFailures}.`);
  lines.push("");
  lines.push(
    "Note: File 5 (Distributions) is not imported. Paid-to-date comes from the app engine once allocations and dates exist.",
  );
  return lines.join("\n");
}
