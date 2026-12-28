import { INTERNAL_ORG_ID, SEED_ADMIN_USER_ID } from "../constants";

/** User rows and auth identities to keep when wiping the DB for CSV import. */
export const CSV_IMPORT_PRESERVED_USER_IDS: readonly string[] = [SEED_ADMIN_USER_ID];

/** Org row to keep (e.g. internal staff org). All other orgs are removed. */
export const CSV_IMPORT_PRESERVED_ORG_ID = INTERNAL_ORG_ID;

/** CSV header for the Kanban column / project status in the Job Board export (column F). */
export const JOB_BOARD_SECTION_COLUMN_HEADER = "Section/Column" as const;

/**
 * When a project row has an empty `Section/Column`, import assigns this status name
 * (inserted with the other CSV-derived statuses when needed).
 */
export const JOB_BOARD_UNCATEGORIZED_SECTION_NAME = "Uncategorized" as const;

/** Subfolder under the repo root where bundled CSV imports read files (`source: "bundled"`). */
export const BUNDLED_CSV_DIRECTORY = "CSVs";

/** Snapshot subfolder name under {@link BUNDLED_CSV_DIRECTORY}, e.g. `CSVs/2026-05-25/`. */
export const CSV_SNAPSHOT_DIR_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lowercased filename prefixes used to find each CSV in a snapshot folder.
 * Matching is by prefix, not exact name, so export date suffixes and copy markers
 * (`Job_Board (2).csv`) are irrelevant. Distributions is deliberately absent —
 * it is not imported.
 */
export const CSV_FILE_PREFIXES = {
  investingEntities: "investing_entities",
  activeInvestments: "active_investments",
  positions: "positions",
  jobBoard: "job_board",
  contacts: "contacts",
  contributions: "contributions",
} as const;

/**
 * CSVs the importer will run without. Contributions supplies each allocation's investment
 * date, but the three snapshots taken before 2026-08-14 predate that export — requiring it
 * would make them un-importable. Missing it costs the dates, not the import.
 */
export const OPTIONAL_CSV_KEYS = ["contributions"] as const;

/** FormData field names for upload mode. */
export const UPLOAD_FIELD_NAMES = {
  investingEntities: "investing_entities",
  activeInvestments: "active_investments",
  positions: "positions",
  jobBoard: "job_board",
  distributions: "distributions",
  contacts: "contacts",
  contributions: "contributions",
} as const;
