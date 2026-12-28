/**
 * Dashboard Filter Options Hook
 * 
 * Purpose: Derives FilterConfig[] with populated options from summary.tableRows
 * Used in: features/dashboard/index.tsx to feed <FiltersHeader />
 * Why: Avoids a separate API call — tableRows already contains company/investor/project
 *      for every allocation, so extracting unique values + counts is trivial client-side
 * 
 * Steps:
 * 1. Accept tableRows (or undefined while loading)
 * 2. For each base filter, extract unique values and counts from the rows
 * 3. Return FilterConfig[] with options populated
 */

import { useMemo } from "react"
import {
  dashboardBaseFilters,
  dashboardFieldMap,
  type DashboardTableItem,
} from "../config/dashboard-filter-config"
import type { FilterConfig, FilterOption } from "@/features/filters-param/filtering-feature/components/filter-types"

//////////////////////////////////
// Hook
//////////////////////////////////

/**
 * Builds filter configs with options derived from the summary tableRows
 * WHY: useMemo avoids recalculating on every render — only recomputes when tableRows changes
 * HOW: Iterates each base filter, counts unique values in the matching field,
 *      and returns a new FilterConfig with sorted options
 * @param {DashboardTableItem[] | undefined} tableRows - Rows from DashboardSummary
 * @returns {FilterConfig[]} Base filters enriched with options and counts
 */
export function useDashboardFilterOptions(
  tableRows: DashboardTableItem[] | undefined
): FilterConfig[] {
  return useMemo(() => {
    // While summary is still loading, return bare configs (no options)
    if (!tableRows) return dashboardBaseFilters

    return dashboardBaseFilters.map((base) => {
      // Look up which DashboardTableItem field this filter reads
      const field = dashboardFieldMap[base.key]
      if (!field) return base

      // Count occurrences of each unique value
      const counts = new Map<string, number>()
      for (const row of tableRows) {
        const v = String(row[field] ?? "")
        if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
      }

      // Build sorted FilterOption array
      const options: FilterOption[] = Array.from(counts.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([value, count]) => ({
          label: value,
          value,
          count,
          initialCount: count,
        }))

      return { ...base, options }
    })
  }, [tableRows])
}
