/** Parse currency strings like "$525,633" or "119920.28". */
export function parseMoney(value: string | undefined): number {
  if (value == null || value === "") return 0;
  const s = String(value).trim();
  if (s === "" || s === "--") return 0;
  const n = Number.parseFloat(s.replace(/[$,]/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

/** The calendar day of a date text, or null. JavaScript reads "9/12/2025" in local time, so its day is local too. */
function calendarDay(s: string): string | null {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
}

/** Parse US-style dates to YYYY-MM-DD or null. */
export function parseIsoDate(value: string | undefined): string | null {
  if (value == null || value === "") return null;
  const s = String(value).trim();
  if (s === "" || s === "--") return null;
  return calendarDay(s);
}

/** Extract first parseable date from noisy Job Board text. */
export function parseLooseDate(value: string | undefined): string | null {
  if (value == null || value === "") return null;
  const s = String(value).trim();
  if (s === "" || s === "--") return null;
  const day0 = calendarDay(s);
  if (day0) return day0;
  const m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (!m) return null;
  let month = Number(m[1]);
  let day = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}
