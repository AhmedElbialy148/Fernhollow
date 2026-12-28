/**
 * Minimal RFC-style CSV parser (quoted fields, escaped quotes, newlines inside quotes).
 *
 * Strips a leading UTF-8 BOM first: the Asana Job Board export is BOM-prefixed, which
 * would otherwise make the first header `﻿Task ID` and every `row["Task ID"]`
 * lookup silently empty.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let inQuotes = false;
  while (i < text.length) {
    const c = text[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      i++;
      continue;
    }
    if (c === "\n") {
      row.push(field);
      field = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
      i++;
      continue;
    }
    if (c === "\r") {
      i++;
      continue;
    }
    field += c;
    i++;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

export function csvRowsToRecords(rows: string[][]): Record<string, string>[] {
  if (rows.length < 1) return [];
  const headers = rows[0]!.map((h) => h.trim());
  return rows.slice(1).map((cells) => {
    const o: Record<string, string> = {};
    headers.forEach((h, idx) => {
      o[h] = cells[idx] ?? "";
    });
    return o;
  });
}

export function parseCsvToRecords(text: string): Record<string, string>[] {
  return csvRowsToRecords(parseCsv(text));
}

/** When the same header appears twice (e.g. two `Title Company` columns), suffix ` (2)`, ` (3)`, … */
function buildDuplicateSafeHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((h) => {
    const base = h.trim();
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
}

/**
 * Like {@link parseCsvToRecords} but disambiguates duplicate column names (Asana Job Board exports).
 */
export function parseCsvToRecordsWithDuplicateHeaders(text: string): Record<string, string>[] {
  const rows = parseCsv(text);
  if (rows.length < 1) return [];
  const headers = buildDuplicateSafeHeaders(rows[0]!);
  return rows.slice(1).map((cells) => {
    const o: Record<string, string> = {};
    headers.forEach((h, idx) => {
      o[h] = cells[idx] ?? "";
    });
    return o;
  });
}

export type ParsedCsvWithHeaderRow = {
  records: Record<string, string>[];
  /** Index of the row used as column headers, or 0 when the first row was used (fallback). */
  headerRowIndex: number;
};

/**
 * Some exports prepend a disclaimer row before the real header. Finds the first row whose
 * first cell equals `firstHeaderCell` and uses that row as column headers.
 */
export function parseCsvToRecordsFromFirstColumnHeader(
  text: string,
  firstHeaderCell: string,
): ParsedCsvWithHeaderRow {
  const rows = parseCsv(text);
  const target = firstHeaderCell.trim();
  const headerIdx = rows.findIndex((r) => (r[0] ?? "").trim() === target);
  if (headerIdx < 0) {
    return { records: csvRowsToRecords(rows), headerRowIndex: 0 };
  }
  const headers = rows[headerIdx]!.map((h) => h.trim());
  const records = rows.slice(headerIdx + 1).map((cells) => {
    const o: Record<string, string> = {};
    headers.forEach((h, idx) => {
      o[h] = cells[idx] ?? "";
    });
    return o;
  });
  return { records, headerRowIndex: headerIdx };
}
