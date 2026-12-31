import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { EXPORT_CSV_LIMIT, toCsv } from "@/lib/utils-server";
import { hasModulePermission, todayUTC } from "@/lib/utils";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, asAppPrincipal } from "@/shared/api/guards/rbac";
import {
  buildAllocationsFacets,
  dedupeNewsletterRaw,
  matchesRawAllocation,
  rawToExpirationRow,
  rawToNewsletterApiRow,
  sortExpirationRows,
  type ExpirationReportRow,
  type FacetsSearchParams,
  type RawAllocationForFacets,
} from "@/lib/allocations-facets-report";

/** Newsletter-style row: one per unique investor + company + property. */
export interface NewsletterTrackerRow {
  id: string;
  company: string;
  investor: string;
  property: string;
  email: string;
}

/** Note-expirations row: one per allocation with extra fields. */
export interface NoteExpirationRow {
  id: string;
  company: string;
  investor: string;
  property: string;
  inv_amount: number;
  rate: number;
  expiration_date: string | null;
  days_until_expiration: number | null;
  contact_info: string;
}

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const FETCH_CAP = 10_000;

const FACETS_SELECT =
  "id, created_at, investor_org_id, project_id, allocation_amount, interest_rate_percentage, note_maturity_date, investor_org:orgs(name, note_expiration_date, org_members(created_at, role:roles(key), user:users(email))), project:projects(address, company_id, company:companies(id, name))";

type NewsletterApiRow = NewsletterTrackerRow;

function sortNewsletterRows(
  rows: NewsletterApiRow[],
  sortColumn: string,
  sortDir: "asc" | "desc",
): NewsletterApiRow[] {
  const key = (sortColumn || "investor").toLowerCase().replace(/_/g, "");
  const order = sortDir === "desc" ? -1 : 1;
  const keys = ["company", "investor", "property", "email"] as const;
  const sortKey = keys.includes(key as (typeof keys)[number]) ? key : "investor";
  const copy = [...rows];
  copy.sort((a, b) => {
    const va = String(a[sortKey as keyof NewsletterApiRow] ?? "").toLowerCase();
    const vb = String(b[sortKey as keyof NewsletterApiRow] ?? "").toLowerCase();
    if (va < vb) return -1 * order;
    if (va > vb) return 1 * order;
    return 0;
  });
  return copy;
}

function parseFacetsParams(searchParams: URLSearchParams): FacetsSearchParams {
  return {
    search: searchParams.get("search") || null,
    company_search: searchParams.get("company_search") || null,
    investor_search: searchParams.get("investor_search") || null,
    property_search: searchParams.get("property_search") || null,
    email_search: searchParams.get("email_search") || null,
    company_ids: searchParams.get("company_ids")
      ? searchParams.get("company_ids")!.split(",").map((s) => s.trim()).filter(Boolean)
      : null,
    investor_ids: searchParams.get("investor_ids")
      ? searchParams.get("investor_ids")!.split(",").map((s) => s.trim()).filter(Boolean)
      : null,
    expiration_date_start: searchParams.get("expiration_date_start") || null,
    expiration_date_end: searchParams.get("expiration_date_end") || null,
  };
}

/**
 * GET /api/allocations/facets
 * report=newsletter | expirations — no RPC; in-memory filter/sort/pagination.
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function allocationsFacets(request, ctx) {
  try {
    const principal = asAppPrincipal(ctx.principal);

    const { searchParams } = new URL(request.url);
    const exportAsCsv = searchParams.get("export_as") === "csv";

    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = exportAsCsv
      ? EXPORT_CSV_LIMIT
      : Math.min(MAX_LIMIT, Math.max(1, parseInt(searchParams.get("limit") || String(DEFAULT_LIMIT), 10)));
    const offset = (page - 1) * limit;

    const sortParam = searchParams.get("sort");
    const report = searchParams.get("report") || "newsletter";
    const facetsModule =
      report === "expirations" ? ModuleKey.NOTE_EXPIRATIONS : ModuleKey.NEWSLETTER_TRACKER;
    if (!hasModulePermission(principal.modulePermissions, facetsModule, "can_view")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const defaultSortKey = report === "expirations" ? "expirationDate" : "investor";
    const [sortKeyRaw, sortDirRaw] = sortParam?.split(":").map((s) => s?.trim()) || [];
    const sortKey = sortKeyRaw || defaultSortKey;
    const sortDir = sortDirRaw?.toLowerCase() === "desc" ? "desc" : "asc";

    const isInternalUser = principal.isInternal;
    const userOrgIds = principal.orgMemberships.map((m) => m.org_id);

    const db = await createAdminClient();
    let query = db.from("allocations").select(FACETS_SELECT).limit(FETCH_CAP);
    if (!isInternalUser) {
      query = query.in("investor_org_id", userOrgIds);
    }

    const { data: rawList, error } = await query;
    if (error) throw error;

    const raw = (rawList ?? []) as RawAllocationForFacets[];
    const fp = parseFacetsParams(searchParams);
    const filteredRaw = raw.filter((a) => matchesRawAllocation(a, fp));
    const asOf = todayUTC();

    if (report === "newsletter") {
      const deduped = dedupeNewsletterRaw(filteredRaw);
      let apiRows: NewsletterApiRow[] = deduped.map((a) => rawToNewsletterApiRow(a));
      apiRows = sortNewsletterRows(apiRows, sortKey, sortDir);
      const total = apiRows.length;
      const pageRows = apiRows.slice(offset, offset + limit);

      const expRowsForFacets: ExpirationReportRow[] = deduped.map((a) =>
        rawToExpirationRow(a, asOf),
      );
      const uniqueValues = buildAllocationsFacets(expRowsForFacets);

      if (exportAsCsv) {
        const csv = toCsv(
          apiRows as unknown as Record<string, unknown>[],
          ["company", "investor", "property", "email"],
          ["id", "company_id", "investor_org_id"],
        );
        return new NextResponse(csv, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="newsletter-subscribers.csv"',
          },
        });
      }

      return NextResponse.json(
        {
          data: pageRows,
          total,
          uniqueValues,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
        { status: 200 },
      );
    }

    let expRows: ExpirationReportRow[] = filteredRaw.map((a) => rawToExpirationRow(a, asOf));
    expRows = sortExpirationRows(expRows, sortKey, sortDir);
    const total = expRows.length;
    const pageRows = expRows.slice(offset, offset + limit);

    const uniqueValues = buildAllocationsFacets(expRows);

    if (exportAsCsv) {
      const csv = toCsv(
        expRows as unknown as Record<string, unknown>[],
        [
          "company",
          "investor",
          "property",
          "inv_amount",
          "rate",
          "expiration_date",
          "days_until_expiration",
          "contact_info",
          "email",
        ],
        // toCsv appends any key not listed above, so the internal identifiers have to be
        // excluded explicitly or the file trails raw UUIDs after the readable columns.
        ["id", "company_id", "investor_org_id"],
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="note-expirations.csv"',
        },
      });
    }

    const data: NoteExpirationRow[] = pageRows.map((r) => ({
      id: r.id,
      company: r.company,
      investor: r.investor,
      property: r.property,
      inv_amount: r.inv_amount,
      rate: r.rate,
      expiration_date: r.expiration_date,
      days_until_expiration: r.days_until_expiration,
      contact_info: r.contact_info,
    }));

    return NextResponse.json(
      {
        data,
        total,
        uniqueValues,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    console.error("Error fetching allocations facets:", error);
    return NextResponse.json({ error: "Failed to fetch allocations" }, { status: 500 });
  }
  },
});
