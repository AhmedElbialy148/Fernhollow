import { ModuleKey } from "@/lib/constants";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { EXPORT_CSV_LIMIT, toCsv } from "@/lib/utils-server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";

/**
 * @file app/api/orgs/investors-with-facets/route.ts
 * Faceted investor-org list for the Investors page, backed by the
 * `get_investor_orgs_with_facets` RPC.
 */

/** RPC-shaped empty result, returned without a DB call when a caller may see no orgs. */
const EMPTY_INVESTOR_RESULT = {
  data: [],
  total: 0,
  uniqueValues: {},
  summary: {
    investor_count: 0,
    total_invested_sum: 0,
    total_invested_active_sum: 0,
    total_projects_count_sum: 0,
  },
};

/**
 * GET /api/orgs/investors-with-facets
 * Paginated investor orgs with filters, sort, and facet-shaped response (uniqueValues may be {}).
 *
 * Tenant-scoped (audit F-12): internal callers see every investor org; everyone else is
 * limited to orgs they are a member of. The limit is applied through `p_org_ids`, which the
 * RPC filters on before computing facets, totals and the summary, so nothing leaks through
 * those either.
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.INVESTORS, "can_view")],
  handler: async function investorsWithFacets(request, ctx) {
  try {
    const { searchParams } = new URL(request.url);
    const exportAsCsv = searchParams.get("export_as") === "csv";

    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = exportAsCsv
      ? EXPORT_CSV_LIMIT
      : Math.min(1000, Math.max(1, parseInt(searchParams.get("limit") || "10", 10)));
    const offset = (page - 1) * limit;

    const sortParam = searchParams.get("sort");
    const p_sort_specs =
      sortParam && sortParam.trim()
        ? sortParam.split(",").map((part) => {
            const [col, dir] = part.split(":").map((s) => s.trim());
            const d = dir?.toLowerCase() === "desc" ? "desc" : "asc";
            return { column: col || "name", direction: d };
          })
        : [{ column: "name", direction: "asc" }];

    const db = await createAdminClient();

    const numOrNull = (v: string | null) => {
      if (v == null || !String(v).trim()) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const intOrNull = (v: string | null) => {
      if (v == null || !String(v).trim()) return null;
      const n = parseInt(v, 10);
      return Number.isFinite(n) ? n : null;
    };

    const orgIdsRaw = searchParams.get("org_ids");
    const p_org_ids =
      orgIdsRaw != null && orgIdsRaw.trim() !== ""
        ? orgIdsRaw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : null;

    // Tenant scope (F-12). The RPC treats a NULL *or empty* p_org_ids as "all orgs", so a
    // non-internal caller must never reach it with an empty list: intersect the requested
    // ids with the caller's memberships, and short-circuit when nothing is left.
    const principal = asAppPrincipal(ctx.principal);
    let scopedOrgIds: string[] | null = p_org_ids && p_org_ids.length > 0 ? p_org_ids : null;
    if (!principal.isInternal) {
      const ownOrgIds = new Set(principal.orgMemberships.map((m) => m.org_id));
      scopedOrgIds = (scopedOrgIds ?? [...ownOrgIds]).filter((id) => ownOrgIds.has(id));
    }
    const callerSeesNoOrgs = scopedOrgIds !== null && scopedOrgIds.length === 0;

    /**
     * Multi-select values arrive as **repeated** params, one per selection, and each is
     * kept whole. They must not be split on "," — a single project address
     * ("120 Example Avenue E, 1-6, Springfield - FL - 00000") or entity name
     * ("Example IRA Custodian, LLC FBO …") contains commas, and splitting turned one
     * real selection into fragments that matched no rows, so the filter returned nothing.
     */
    const listParam = (key: string): string[] | null => {
      const values = searchParams.getAll(key).map((s) => s.trim()).filter(Boolean);
      return values.length > 0 ? values : null;
    };
    const p_project_addresses = listParam("project_names");
    const p_names = listParam("names");
    const p_entity_names = listParam("entity_names");
    const p_emails = listParam("emails");

    const { data: rpcResult, error } = callerSeesNoOrgs
      ? { data: EMPTY_INVESTOR_RESULT, error: null }
      : await db.rpc("get_investor_orgs_with_facets", {
          p_search: searchParams.get("search")?.trim() || null,
          p_name_search: searchParams.get("name_search")?.trim() || null,
          p_email_search: searchParams.get("email_search")?.trim() || null,
          p_entity_name_search: searchParams.get("entity_name_search")?.trim() || null,
          p_names,
          p_entity_names,
          p_emails,
          p_note_expiration_from: searchParams.get("noteExpirationDate_filter_start")?.trim() || null,
          p_note_expiration_to: searchParams.get("noteExpirationDate_filter_end")?.trim() || null,
          p_org_ids: scopedOrgIds,
          p_total_invested_min: numOrNull(searchParams.get("totalInvested_filter_from")),
          p_total_invested_max: numOrNull(searchParams.get("totalInvested_filter_to")),
          p_projects_count_min: intOrNull(searchParams.get("projectsCount_filter_from")),
          p_projects_count_max: intOrNull(searchParams.get("projectsCount_filter_to")),
          p_project_addresses: p_project_addresses && p_project_addresses.length > 0 ? p_project_addresses : null,
          p_limit: limit,
          p_offset: offset,
          p_sort_specs,
          p_facet_columns: ["project_names", "names", "entity_names", "emails"],
        });

    if (error) throw error;

    const data = Array.isArray(rpcResult?.data) ? (rpcResult.data as Record<string, unknown>[]) : [];

    const total = typeof rpcResult?.total === "number" ? rpcResult.total : 0;
    const uniqueValues = rpcResult?.uniqueValues && typeof rpcResult.uniqueValues === "object"
      ? rpcResult.uniqueValues
      : {};
    // The whole object passes through, so `total_invested_active_sum` needs no plumbing —
    // only the empty-state fallback has to list it.
    const summary = rpcResult?.summary ?? {
      investor_count: 0,
      total_invested_sum: 0,
      total_invested_active_sum: 0,
      total_projects_count_sum: 0,
    };

    if (exportAsCsv) {
      const flatRows = data.map((org: Record<string, unknown>) => {
        const members = org.members as { user?: { name?: string; email?: string } }[] | undefined;
        const firstMember = members?.[0];
        const projectNames = Array.isArray(org.projectNames)
          ? (org.projectNames as string[]).join("; ")
          : "";
        // Headers name the two identities explicitly: the investing entity holds the money,
        // the contact is the person Fernhollow deals with, and one contact often fronts several
        // entities. "name"/"admin_name" left it ambiguous which was which.
        // Mirrors the on-screen columns, in the same order. No org id: it means nothing in
        // a spreadsheet and the table never shows it.
        return {
          contact_name: firstMember?.user?.name ?? "",
          entity_name: org.name,
          total_invested: org.totalInvested ?? "",
          note_expiration_date: org.note_expiration_date ?? "",
          projects_count: org.projectsCount ?? "",
          project_names: projectNames,
          contact_email: firstMember?.user?.email ?? "",
        };
      });
      const csv = toCsv(flatRows);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="investor-orgs.csv"',
        },
      });
    }

    return NextResponse.json(
      {
        data,
        total,
        uniqueValues,
        summary,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("Error fetching investor orgs with facets:", error);
    return NextResponse.json({ error: "Failed to fetch investor orgs" }, { status: 500 });
  }
  },
});
