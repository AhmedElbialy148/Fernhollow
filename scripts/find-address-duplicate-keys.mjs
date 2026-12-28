/**
 * Usage: node scripts/find-address-duplicate-keys.mjs <path-to-json-array>
 * JSON: array of objects with at least { address, idx?, id? }
 * Uses same normalization as lib/csv-import/address-match.ts (normalizeAddressKey).
 */
import fs from "fs";

function normalizeAddressKey(name) {
  return name
    .toLowerCase()
    .replace(/[.,#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const raw =
  process.argv[2] && process.argv[2] !== "-"
    ? fs.readFileSync(process.argv[2], "utf8")
    : fs.readFileSync(0, "utf8");
const rows = JSON.parse(raw);
const byKey = new Map();
for (const row of rows) {
  const addr = row.address ?? row.Name;
  if (typeof addr !== "string") continue;
  const k = normalizeAddressKey(addr);
  if (!byKey.has(k)) byKey.set(k, []);
  byKey.get(k).push({
    idx: row.idx,
    id: row.id,
    addressRaw: addr,
  });
}

const duplicates = [...byKey.entries()]
  .filter(([, list]) => list.length > 1)
  .map(([key, list]) => ({ normalizedKey: key, count: list.length, rows: list }));

console.log(
  JSON.stringify(
    {
      totalRows: rows.length,
      uniqueNormalizedKeys: byKey.size,
      duplicateNormalizedKeyGroups: duplicates.length,
      duplicates,
    },
    null,
    2,
  ),
);
