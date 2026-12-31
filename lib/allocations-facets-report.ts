/**
 * Newsletter + note-expirations report rows without DB RPC.
 */

import { parseUTCDate, todayUTC } from "@/lib/utils";

export type RawAllocationForFacets = {
  id: string;
  created_at: string;
  investor_org_id: string;
  project_id: string;
  allocation_amount: number | string | null;
  interest_rate_percentage: number | string | null;
  note_maturity_date: string | null;
  investor_org?: {
    name?: string | null;
    note_expiration_date?: string | null;
    org_members?: {
      created_at?: string | null;
      role?: { key?: string | null } | null;
      user?: { email?: string | null } | null;
    }[] | null;
  } | null;
  project?: {
    address?: string | null;
    company_id?: string | null;
    company?: { name?: string | null; id?: string | null } | null;
  } | null;
};

export type ExpirationReportRow = {
  id: string;
  company_id: string | null;
  investor_org_id: string;
  company: string;
  investor: string;
  property: string;
  inv_amount: number;
  rate: number;
  expiration_date: string | null;
  days_until_expiration: number | null;
  contact_info: string;
  email: string;
};

function daysUntilMaturity(maturityYmd: string | null, asOf: Date): number | null {
  if (!maturityYmd) return null;
  const mat = parseUTCDate(maturityYmd);
  if (!mat) return null;
  const ms = mat.getTime() - asOf.getTime();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

/**
 * The investor's term governs unless this allocation overrides it — same precedence as
 * effectiveMaturityDate() in the accrual engine, so the report and the interest agree.
 */
function expirationDate(a: RawAllocationForFacets): string | null {
  const raw = a.note_maturity_date ?? a.investor_org?.note_expiration_date ?? null;
  return raw ? String(raw).slice(0, 10) : null;
}

/** The investor's contact: its first admin, as on the Investors page. Falls back to the org name. */
function contactEmail(a: RawAllocationForFacets): string {
  const [contact] = (a.investor_org?.org_members ?? [])
    .filter((m) => m.role?.key === "admin")
    .sort((x, y) => String(x.created_at ?? "").localeCompare(String(y.created_at ?? "")));
  return contact?.user?.email || a.investor_org?.name || "N/A";
}

export function rawToExpirationRow(a: RawAllocationForFacets, asOf: Date): ExpirationReportRow {
  const company = a.project?.company?.name ?? "N/A";
  const investor = a.investor_org?.name ?? "N/A";
  const property = a.project?.address ?? "N/A";
  const email = contactEmail(a);
  const exp = expirationDate(a);
  return {
    id: a.id,
    company_id: a.project?.company_id ?? a.project?.company?.id ?? null,
    investor_org_id: a.investor_org_id,
    company,
    investor,
    property,
    inv_amount: Number(a.allocation_amount) || 0,
    rate: Number(a.interest_rate_percentage) || 0,
    expiration_date: exp,
    days_until_expiration: daysUntilMaturity(exp, asOf),
    contact_info: email,
    email,
  };
}

/** One allocation per (investor_org_id, project_id), newest `created_at` wins (matches RPC). */
export function dedupeNewsletterRaw(allocations: RawAllocationForFacets[]): RawAllocationForFacets[] {
  const sorted = [...allocations].sort((a, b) =>
    String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
  );
  const seen = new Set<string>();
  const out: RawAllocationForFacets[] = [];
  for (const a of sorted) {
    const key = `${a.investor_org_id}::${a.project_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  return out;
}

export function rawToNewsletterApiRow(a: RawAllocationForFacets) {
  const exp = rawToExpirationRow(a, todayUTC());
  return {
    id: `${a.investor_org_id}_${a.project_id}`,
    company: exp.company,
    investor: exp.investor,
    property: exp.property,
    email: exp.email,
  };
}

export type FacetsSearchParams = {
  search: string | null;
  company_search: string | null;
  investor_search: string | null;
  property_search: string | null;
  email_search: string | null;
  company_ids: string[] | null;
  investor_ids: string[] | null;
  expiration_date_start: string | null;
  expiration_date_end: string | null;
};

function matchesSearch(row: ExpirationReportRow, p: FacetsSearchParams): boolean {
  const s = (p.search ?? "").trim().toLowerCase();
  if (s) {
    const hay = [row.company, row.investor, row.property, row.email, row.contact_info]
      .join(" ")
      .toLowerCase();
    if (!hay.includes(s)) return false;
  }
  if (p.company_search?.trim()) {
    if (!row.company.toLowerCase().includes(p.company_search.trim().toLowerCase())) return false;
  }
  if (p.investor_search?.trim()) {
    if (!row.investor.toLowerCase().includes(p.investor_search.trim().toLowerCase())) return false;
  }
  if (p.property_search?.trim()) {
    if (!row.property.toLowerCase().includes(p.property_search.trim().toLowerCase())) return false;
  }
  if (p.email_search?.trim()) {
    if (!row.email.toLowerCase().includes(p.email_search.trim().toLowerCase())) return false;
  }
  if (p.company_ids?.length) {
    if (!row.company_id || !p.company_ids.includes(row.company_id)) return false;
  }
  if (p.investor_ids?.length) {
    if (!p.investor_ids.includes(row.investor_org_id)) return false;
  }
  if (p.expiration_date_start && row.expiration_date) {
    if (row.expiration_date < p.expiration_date_start) return false;
  }
  if (p.expiration_date_end && row.expiration_date) {
    if (row.expiration_date > p.expiration_date_end) return false;
  }
  if ((p.expiration_date_start || p.expiration_date_end) && !row.expiration_date) return false;
  return true;
}

const EXP_SORT: Record<string, keyof ExpirationReportRow> = {
  company: "company",
  investor: "investor",
  property: "property",
  email: "email",
  contactinfo: "contact_info",
  invamount: "inv_amount",
  rate: "rate",
  expirationdate: "expiration_date",
  daysuntilexpiration: "days_until_expiration",
};

export function sortExpirationRows(
  rows: ExpirationReportRow[],
  sortColumn: string,
  sortDir: "asc" | "desc",
): ExpirationReportRow[] {
  const key =
    EXP_SORT[sortColumn.toLowerCase().replace(/_/g, "")] ?? "expiration_date";
  const mul = sortDir === "desc" ? -1 : 1;
  const copy = [...rows];
  copy.sort((a, b) => {
    const va = a[key];
    const vb = b[key];
    if (va == null && vb == null) return 0;
    if (va == null) return 1 * mul;
    if (vb == null) return -1 * mul;
    if (typeof va === "number" && typeof vb === "number") {
      if (va < vb) return -1 * mul;
      if (va > vb) return 1 * mul;
      return 0;
    }
    const sa = String(va).toLowerCase();
    const sb = String(vb).toLowerCase();
    if (sa < sb) return -1 * mul;
    if (sa > sb) return 1 * mul;
    return 0;
  });
  return copy;
}

export function buildAllocationsFacets(
  rows: ExpirationReportRow[],
): Record<string, { id: string; title: string; available: number; total: number }[]> {
  // `id` must be the value the filter round-trips on, not the label. These facets feed
  // columns declaring `company_ids` / `investor_ids` with `valueField: 'id'`, and the
  // route hands those straight to SQL as `UUID[]` compared against `company_id` /
  // `investor_org_id`. Emitting the display name as the id meant every selection sent a
  // name where a UUID was expected, matched nothing, and the table showed "no data found"
  // for any value on any column.
  const companyMap = new Map<string, { title: string; count: number }>();
  const investorMap = new Map<string, { title: string; count: number }>();

  const tally = (
    map: Map<string, { title: string; count: number }>,
    id: string | null | undefined,
    title: string,
  ) => {
    // Fall back to the label when a row has no id, so the value still appears in the list.
    const key = id ?? title;
    const existing = map.get(key);
    if (existing) existing.count++;
    else map.set(key, { title, count: 1 });
  };

  for (const r of rows) {
    tally(companyMap, r.company_id, r.company);
    tally(investorMap, r.investor_org_id, r.investor);
  }

  const toArr = (m: Map<string, { title: string; count: number }>) =>
    [...m.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([id, { title, count }]) => ({
        id,
        title,
        available: count,
        total: count,
      }));

  return {
    company_unique_values: toArr(companyMap),
    investor_unique_values: toArr(investorMap),
  };
}

export function filterFacetsRows(
  rows: ExpirationReportRow[],
  p: FacetsSearchParams,
): ExpirationReportRow[] {
  return rows.filter((r) => matchesSearch(r, p));
}

export function matchesRawAllocation(a: RawAllocationForFacets, p: FacetsSearchParams): boolean {
  const company = a.project?.company?.name ?? "N/A";
  const investor = a.investor_org?.name ?? "N/A";
  const property = a.project?.address ?? "N/A";
  const email = contactEmail(a);
  const companyId = a.project?.company_id ?? a.project?.company?.id ?? null;
  const exp = expirationDate(a);

  const s = (p.search ?? "").trim().toLowerCase();
  if (s) {
    const hay = [company, investor, property, email].join(" ").toLowerCase();
    if (!hay.includes(s)) return false;
  }
  if (p.company_search?.trim()) {
    if (!company.toLowerCase().includes(p.company_search.trim().toLowerCase())) return false;
  }
  if (p.investor_search?.trim()) {
    if (!investor.toLowerCase().includes(p.investor_search.trim().toLowerCase())) return false;
  }
  if (p.property_search?.trim()) {
    if (!property.toLowerCase().includes(p.property_search.trim().toLowerCase())) return false;
  }
  if (p.email_search?.trim()) {
    if (!email.toLowerCase().includes(p.email_search.trim().toLowerCase())) return false;
  }
  if (p.company_ids?.length) {
    if (!companyId || !p.company_ids.includes(companyId)) return false;
  }
  if (p.investor_ids?.length) {
    if (!p.investor_ids.includes(a.investor_org_id)) return false;
  }
  if (p.expiration_date_start && exp) {
    if (exp < p.expiration_date_start) return false;
  }
  if (p.expiration_date_end && exp) {
    if (exp > p.expiration_date_end) return false;
  }
  if ((p.expiration_date_start || p.expiration_date_end) && !exp) return false;
  return true;
}
