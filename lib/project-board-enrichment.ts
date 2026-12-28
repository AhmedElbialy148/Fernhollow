import type { SupabaseClient } from "@supabase/supabase-js";
import { computeProjectBoardMetrics, type ProjectBoardMetrics } from "@/lib/calculations";

// `investment_type` drives the accrual basis (@/lib/interest-basis). It must stay in this
// select — omit it and every allocation silently falls back to annual simple interest.
const ALLOCATION_SELECT =
  "allocation_amount, accrual_basis_amount, interest_rate_percentage, investment_type, investment_date, inactive_date, status, note_maturity_date, payment_term, project_id, investor_org:orgs(note_expiration_date), transactions(amount, transfer_date, created_at)";

const CHUNK = 120;

export type ProjectSortSpec = { column: string; direction: string };

export interface EquityLeverageFilterParams {
  equityMin: number | null;
  equityMax: number | null;
  leverageMin: number | null;
  leverageMax: number | null;
}

/** Full fetch + in-memory pagination when equity/leverage filters or sort requires true metrics. */
export const PROJECTS_FACETS_MAX_FETCH = 50_000;

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

/**
 * Loads allocations (with transactions) for many projects, grouped by `project_id`.
 */
export async function fetchAllocationsByProjectId(
  supabase: SupabaseClient,
  projectIds: readonly string[]
): Promise<Map<string, Record<string, unknown>[]>> {
  const map = new Map<string, Record<string, unknown>[]>();
  if (projectIds.length === 0) return map;

  for (const chunk of chunkArray(projectIds, CHUNK)) {
    const { data, error } = await supabase
      .from("allocations")
      .select(ALLOCATION_SELECT)
      .in("project_id", chunk);
    if (error) throw error;
    for (const row of data ?? []) {
      const pid = String((row as { project_id: string }).project_id);
      const list = map.get(pid) ?? [];
      list.push(row as Record<string, unknown>);
      map.set(pid, list);
    }
  }
  return map;
}

/** Row shape for ARV / mortgage / status used in board summaries and metrics. */
export type ProjectArvMortgageStatusRow = {
  after_repair_value: number;
  mortgage_amount: number;
  /** `project_statuses.name` when present. Now only used by the closeout check. */
  status_name: string | null;
  /**
   * `project_statuses.include_in_arv` — whether this project counts toward the portfolio
   * totals. Defaults to true when the status is missing, so an unstatused project still
   * counts rather than silently vanishing from the figures.
   */
  include_in_arv: boolean;
};

/**
 * Whether a status name means "sold / done".
 *
 * Scope note: this governs the **"Needs closeout" badge only**. Totals are no longer
 * name-matched — they use the admin-controlled `include_in_arv` flag, see
 * {@link isExcludedFromArv}. The two were deliberately decoupled: excluding a status from
 * the totals is a reporting choice, whereas "needs closeout" means a sold deal still has
 * unsettled investor capital.
 *
 * Substring rather than exact match, because status names are recreated from the Asana
 * Section/Column values on every import. That remains a weakness: renaming the section
 * upstream silently stops the badge appearing, even though the totals keep working.
 */
export function isClosedPropertiesStatus(name: string | null | undefined): boolean {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .includes("closed");
}

/**
 * Whether a project is left out of the portfolio totals, per its status's `include_in_arv`
 * flag. Despite the flag's name it governs all three figures — ARV, equity and investor
 * capital — since a property that is no longer part of the position contributes to none.
 */
export function isExcludedFromArv(row: ProjectArvMortgageStatusRow | undefined): boolean {
  return row?.include_in_arv === false;
}

/**
 * Loads `after_repair_value`, `mortgage_amount`, status name and the totals flag.
 */
export async function fetchProjectArvMortgageById(
  supabase: SupabaseClient,
  projectIds: readonly string[]
): Promise<Map<string, ProjectArvMortgageStatusRow>> {
  const map = new Map<string, ProjectArvMortgageStatusRow>();
  if (projectIds.length === 0) return map;

  for (const chunk of chunkArray(projectIds, CHUNK)) {
    const { data, error } = await supabase
      .from("projects")
      .select("id, after_repair_value, mortgage_amount, project_status:project_statuses(name, include_in_arv)")
      .in("id", chunk);
    if (error) throw error;
    for (const row of data ?? []) {
      const r = row as {
        id: string;
        after_repair_value: unknown;
        mortgage_amount: unknown;
        project_status: { name?: string; include_in_arv?: boolean } | null;
      };
      map.set(String(r.id), {
        after_repair_value: Number(r.after_repair_value) || 0,
        mortgage_amount: Number(r.mortgage_amount) || 0,
        status_name: r.project_status?.name?.trim() ?? null,
        include_in_arv: r.project_status?.include_in_arv !== false,
      });
    }
  }
  return map;
}

export function mergeProjectBoardMetrics(
  row: Record<string, unknown>,
  metrics: ProjectBoardMetrics
): Record<string, unknown> {
  return {
    ...row,
    investor_capital: metrics.investor_capital,
    investor_current_value: metrics.investor_current_value,
    equity: metrics.equity,
    leverage_percentage: metrics.leverage_percentage,
  };
}

/**
 * Whether a project sits in Closed Properties but has never been through the closeout
 * flow, so its investors' capital was never distributed or reallocated.
 *
 * Dragging a card into Closed Properties is a board move; it settles nothing. The
 * closeout flow (`POST /api/projects/[id]/close`) is what marks allocations inactive.
 * Both are legitimate — staff often file a sold property before there is somewhere to
 * reallocate the money — so this flags the gap rather than treating either as wrong.
 *
 * True when the project is filed as closed and still has at least one live allocation.
 * A closed project with no allocations has nothing to settle and is not flagged.
 */
export function projectNeedsCloseout(
  projectId: string,
  allocationMap: Map<string, Record<string, unknown>[]>,
  arvMap: Map<string, ProjectArvMortgageStatusRow>
): boolean {
  const row = arvMap.get(projectId);
  if (!row || !isClosedPropertiesStatus(row.status_name)) return false;
  const allocations = allocationMap.get(projectId) ?? [];
  return allocations.some(
    (a) => String((a as { status?: unknown }).status ?? "").trim().toLowerCase() !== "inactive"
  );
}

function projectMetricsFromMaps(
  projectId: string,
  allocationMap: Map<string, Record<string, unknown>[]>,
  arvMap: Map<string, ProjectArvMortgageStatusRow>
): ProjectBoardMetrics | null {
  const arvRow = arvMap.get(projectId);
  if (!arvRow) return null;
  const allocs = allocationMap.get(projectId) ?? [];
  return computeProjectBoardMetrics(
    arvRow.after_repair_value,
    arvRow.mortgage_amount,
    allocs
  );
}

export function passesEquityLeverageFilters(
  metrics: ProjectBoardMetrics,
  f: EquityLeverageFilterParams
): boolean {
  if (f.equityMin != null && metrics.equity < f.equityMin) return false;
  if (f.equityMax != null && metrics.equity > f.equityMax) return false;
  if (f.leverageMin != null && metrics.leverage_percentage < f.leverageMin) return false;
  if (f.leverageMax != null && metrics.leverage_percentage > f.leverageMax) return false;
  return true;
}

export function sortSpecsNeedDistributionSort(specs: readonly ProjectSortSpec[]): boolean {
  return specs.some((s) => {
    const c = (s.column || "").toLowerCase();
    return (
      c === "equity" ||
      c === "leverage_percentage" ||
      c === "leveragepercentage"
    );
  });
}

function compareValues(
  a: unknown,
  b: unknown,
  dir: "asc" | "desc"
): number {
  const mul = dir === "desc" ? -1 : 1;
  if (a == null && b == null) return 0;
  if (a == null) return -1 * mul;
  if (b == null) return 1 * mul;
  if (typeof a === "number" && typeof b === "number") {
    if (a === b) return 0;
    return a < b ? -1 * mul : 1 * mul;
  }
  const sa = String(a);
  const sb = String(b);
  if (sa === sb) return 0;
  return sa < sb ? -1 * mul : 1 * mul;
}

/**
 * Sorts enriched project rows in memory (whitelist columns mapped to row keys).
 */
export function sortEnrichedProjects(
  rows: Record<string, unknown>[],
  specs: readonly ProjectSortSpec[]
): Record<string, unknown>[] {
  if (specs.length === 0) return rows;
  const copy = [...rows];
  copy.sort((ra, rb) => {
    for (const spec of specs) {
      const col = (spec.column || "created_at").toLowerCase();
      const dir = spec.direction?.toLowerCase() === "desc" ? "desc" : "asc";
      const key =
        col === "arv"
          ? "after_repair_value"
          : col === "mortgage" || col === "mortgage_amount"
            ? "mortgage_amount"
            : col === "owner" || col === "company"
              ? "company"
              : col === "lender"
                ? "lender_org"
                : col;
      let va: unknown;
      let vb: unknown;
      if (key === "company" || key === "lender_org") {
        const ca = ra[key] as { name?: string } | undefined;
        const cb = rb[key] as { name?: string } | undefined;
        va = ca?.name ?? "";
        vb = cb?.name ?? "";
      } else if (col === "status") {
        const sa = ra.project_status as { sort_order?: number; name?: string } | undefined;
        const sb = rb.project_status as { sort_order?: number; name?: string } | undefined;
        va = sa?.sort_order ?? 9999;
        vb = sb?.sort_order ?? 9999;
      } else {
        va = ra[key];
        vb = rb[key];
      }
      const cmp = compareValues(va, vb, dir);
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
  return copy;
}

export interface FacetsSummary {
  total_arv: number;
  total_equity: number;
  total_investor_capital: number;
}

export function sumMetricsForProjects(
  projectIds: readonly string[],
  allocationMap: Map<string, Record<string, unknown>[]>,
  arvMap: Map<string, ProjectArvMortgageStatusRow>,
  equityLeverage: EquityLeverageFilterParams
): FacetsSummary {
  let total_arv = 0;
  let total_equity = 0;
  let total_investor_capital = 0;

  const hasEl =
    equityLeverage.equityMin != null ||
    equityLeverage.equityMax != null ||
    equityLeverage.leverageMin != null ||
    equityLeverage.leverageMax != null;

  for (const id of projectIds) {
    const m = projectMetricsFromMaps(id, allocationMap, arvMap);
    if (!m) continue;
    if (hasEl && !passesEquityLeverageFilters(m, equityLeverage)) continue;
    const row = arvMap.get(id);
    // A property whose status is excluded contributes nothing to the current position, so
    // it drops out of every headline total — not just ARV. Which statuses count is set by
    // the admin in Configuration → Project Status.
    if (isExcludedFromArv(row)) continue;
    total_arv += row?.after_repair_value ?? 0;
    total_equity += m.equity;
    total_investor_capital += m.investor_capital;
  }

  return { total_arv, total_equity, total_investor_capital };
}
