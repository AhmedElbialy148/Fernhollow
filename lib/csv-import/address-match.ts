/**
 * Fuzzy-match a free-text address to keys in a map (Job Board name vs File 2 address,
 * File 2 address vs Job Board keys, Positions vs project keys).
 */

/** Same normalization used across CSV sources. */
export function normalizeAddressKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function loosenAddressKey(key: string): string {
  let s = key;
  s = s.replace(/\bflorida\b/gi, "fl");
  s = s.replace(/\bstreet\b/gi, "st");
  s = s.replace(/\bavenue\b/gi, "ave");
  s = s.replace(/\bboulevard\b/gi, "blvd");
  s = s.replace(/\bdrive\b/gi, "dr");
  s = s.replace(/\blane\b/gi, "ln");
  s = s.replace(/\broad\b/gi, "rd");
  s = s.replace(/\bcourt\b/gi, "ct");
  s = s.replace(/\bplace\b/gi, "pl");
  s = s.replace(/\bnorth\b/gi, "n");
  s = s.replace(/\bsouth\b/gi, "s");
  s = s.replace(/\beast\b/gi, "e");
  s = s.replace(/\bwest\b/gi, "w");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

function extractZip5(key: string): string | null {
  const m = key.match(/\b(\d{5})\b/);
  return m ? m[1]! : null;
}

function extractPrimaryStreetNumber(key: string): string | null {
  const m = key.match(/\b(\d{1,6})\b/);
  return m ? m[1]! : null;
}

function tokenSet(key: string): Set<string> {
  return new Set(
    key
      .split(" ")
      .map((t) => t.trim())
      .filter((t) => t.length > 0),
  );
}

function jaccard(a: string, b: string): number {
  const A = tokenSet(a);
  const B = tokenSet(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const t of A) {
    if (B.has(t)) inter++;
  }
  const union = A.size + B.size - inter;
  return union > 0 ? inter / union : 0;
}

const JACCARD_MIN = 0.42;
const JACCARD_MIN_WITH_ZIP = 0.28;

/**
 * Match `needle` (address string from any file) to one entry in `map` by comparing
 * against each map key (normalized addresses / property names).
 */
export function matchAddressStringToMap<T>(needle: string, map: Map<string, T>): T | undefined {
  const nk = normalizeAddressKey(needle);
  if (!nk) return undefined;

  for (const [addrKey, value] of map) {
    if (addrKey === nk || addrKey.includes(nk) || nk.includes(addrKey)) {
      return value;
    }
  }

  const looseNk = loosenAddressKey(nk);
  for (const [addrKey, value] of map) {
    const looseAk = loosenAddressKey(addrKey);
    if (looseNk === looseAk) return value;
    const minLen = Math.min(looseNk.length, looseAk.length);
    if (minLen >= 18 && (looseNk.includes(looseAk) || looseAk.includes(looseNk))) {
      return value;
    }
  }

  const zipNk = extractZip5(nk);
  const numNk = extractPrimaryStreetNumber(nk);

  let best: { value: T; score: number; addrKey: string } | undefined;
  for (const [addrKey, value] of map) {
    const zipAk = extractZip5(addrKey);
    if (zipNk && zipAk && zipNk !== zipAk) continue;
    const numAk = extractPrimaryStreetNumber(addrKey);
    if (numNk && numAk && numNk !== numAk) continue;

    const score = Math.max(
      jaccard(nk, addrKey),
      jaccard(loosenAddressKey(nk), loosenAddressKey(addrKey)),
    );
    if (score > (best?.score ?? 0)) best = { value, score, addrKey };
  }

  if (!best) return undefined;
  if (best.score >= JACCARD_MIN) return best.value;
  if (zipNk && extractZip5(best.addrKey) === zipNk && best.score >= JACCARD_MIN_WITH_ZIP) {
    return best.value;
  }
  return undefined;
}
