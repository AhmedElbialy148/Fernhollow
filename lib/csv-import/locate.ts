/**
 * Finding and loading a CSV snapshot folder from disk.
 *
 * Shared by the CLI (`scripts/csv-import.ts`) and the bundled mode of
 * `POST /api/admin/csv-import`, so both resolve the same folder using the same
 * prefix-based filename matching. Before this module the route read hardcoded
 * filenames out of `CSVs/` root while the CLI scanned dated subfolders — the two
 * drifted and the route's bundled mode broke.
 *
 * Server-only: imports `fs`. Do not import from a client component.
 */

import { readdirSync, statSync } from "fs";
import { readFile } from "fs/promises";
import { join, resolve } from "path";
import {
  BUNDLED_CSV_DIRECTORY,
  CSV_FILE_PREFIXES,
  CSV_SNAPSHOT_DIR_PATTERN,
} from "./constants";
import type { CsvImportBundle } from "./ingest";

/**
 * Absolute path to each CSV the importer needs. Distributions is not included — it is not
 * imported. Contributions is optional: it supplies allocation investment dates and only
 * exists in snapshots from 2026-08-14 onward.
 */
export type CsvFileSet = {
  investingEntities: string;
  activeInvestments: string;
  positions: string;
  jobBoard: string;
  contacts: string;
  contributions?: string;
};

/** Thrown when a snapshot folder or one of its CSVs cannot be found. Callers map this to a 400, not a 500. */
export class CsvSnapshotNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvSnapshotNotFoundError";
  }
}

/** `YYYY-MM-DD` subfolders of `dir`, oldest first. Lexicographic sort is chronological for this format. */
function listSnapshotDirs(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries
    .filter((name) => CSV_SNAPSHOT_DIR_PATTERN.test(name))
    .filter((name) => {
      try {
        return statSync(join(dir, name)).isDirectory();
      } catch {
        return false;
      }
    })
    .sort();
}

/**
 * Resolve which folder to import from.
 *
 * - `explicitDir` (the CLI's `--dir`) is used as-is, resolved against `cwd`.
 * - Otherwise the newest `CSVs/YYYY-MM-DD/` subfolder wins.
 * - If there are no dated subfolders but `CSVs/` holds CSVs directly, that folder is
 *   used — the pre-dated-folder layout still works.
 *
 * @throws {CsvSnapshotNotFoundError} when neither layout is present.
 */
export function resolveCsvSnapshotDir(explicitDir?: string, cwd: string = process.cwd()): string {
  if (explicitDir) return resolve(cwd, explicitDir);

  const csvsRoot = resolve(cwd, BUNDLED_CSV_DIRECTORY);
  const snapshots = listSnapshotDirs(csvsRoot);
  const latest = snapshots[snapshots.length - 1];
  if (latest) return join(csvsRoot, latest);

  let rootEntries: string[] = [];
  try {
    rootEntries = readdirSync(csvsRoot);
  } catch (e) {
    throw new CsvSnapshotNotFoundError(
      `Cannot read ${csvsRoot}. Create ${BUNDLED_CSV_DIRECTORY}/<YYYY-MM-DD>/ and put the CSVs in it. (${(e as Error).message})`,
    );
  }
  if (rootEntries.some((f) => f.toLowerCase().endsWith(".csv"))) return csvsRoot;

  throw new CsvSnapshotNotFoundError(
    `No YYYY-MM-DD snapshot folder and no CSV files found in ${csvsRoot}. Add ${BUNDLED_CSV_DIRECTORY}/<YYYY-MM-DD>/ with the five required CSVs.`,
  );
}

/** The `.csv` files in `dir`. @throws {CsvSnapshotNotFoundError} when the folder is unreadable. */
function listCsvFiles(dir: string): string[] {
  try {
    return readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".csv"));
  } catch (e) {
    throw new CsvSnapshotNotFoundError(`Cannot read ${dir}. (${(e as Error).message})`);
  }
}

/**
 * Absolute path to the one CSV in `dir` whose filename starts with `prefix`, or undefined.
 *
 * Exported for tools that need only part of a snapshot — `scripts/backfill-investment-dates.ts`
 * wants Positions and Contributions alone, and must not fail because the folder lacks the
 * other three files a full import would require.
 *
 * @param prefix - Lowercase filename prefix, e.g. from {@link CSV_FILE_PREFIXES}.
 */
export function findCsvFileByPrefix(dir: string, prefix: string): string | undefined {
  const match = listCsvFiles(dir).find((f) => f.toLowerCase().startsWith(prefix));
  return match ? join(dir, match) : undefined;
}

/**
 * Match each required CSV in `dir` by filename prefix (case-insensitive).
 *
 * @throws {CsvSnapshotNotFoundError} naming the missing prefix and what the folder does contain.
 */
export function findCsvFiles(dir: string): CsvFileSet {
  const entries = listCsvFiles(dir);

  function find(prefix: string): string | undefined {
    const match = entries.find((f) => f.toLowerCase().startsWith(prefix));
    return match ? join(dir, match) : undefined;
  }

  function pick(prefix: string): string {
    const match = find(prefix);
    if (!match) {
      throw new CsvSnapshotNotFoundError(
        `No CSV matching prefix "${prefix}" in ${dir}. Found: ${entries.join(", ") || "(no .csv files)"}`,
      );
    }
    return match;
  }

  return {
    investingEntities: pick(CSV_FILE_PREFIXES.investingEntities),
    activeInvestments: pick(CSV_FILE_PREFIXES.activeInvestments),
    positions: pick(CSV_FILE_PREFIXES.positions),
    jobBoard: pick(CSV_FILE_PREFIXES.jobBoard),
    contacts: pick(CSV_FILE_PREFIXES.contacts),
    // Optional — see OPTIONAL_CSV_KEYS. Older snapshots predate this export.
    contributions: find(CSV_FILE_PREFIXES.contributions),
  };
}

/** Read every file in `files` into the in-memory bundle `ingestCsvBundle` expects. */
export async function loadCsvBundle(files: CsvFileSet): Promise<CsvImportBundle> {
  const [
    investingEntitiesCsv,
    activeInvestmentsCsv,
    positionsCsv,
    jobBoardCsv,
    contactsCsv,
    contributionsCsv,
  ] = await Promise.all([
    readFile(files.investingEntities, "utf-8"),
    readFile(files.activeInvestments, "utf-8"),
    readFile(files.positions, "utf-8"),
    readFile(files.jobBoard, "utf-8"),
    readFile(files.contacts, "utf-8"),
    files.contributions ? readFile(files.contributions, "utf-8") : Promise.resolve(undefined),
  ]);
  return {
    investingEntitiesCsv,
    activeInvestmentsCsv,
    positionsCsv,
    jobBoardCsv,
    contactsCsv,
    contributionsCsv,
  };
}
