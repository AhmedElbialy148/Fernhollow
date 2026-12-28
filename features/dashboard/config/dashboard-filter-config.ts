/**
 * Dashboard Filter Configuration
 * 
 * Purpose: Centralized configuration for dashboard filters
 * Used in: dashboard index page and TanStack filter options hook
 * Why: Single source of truth for dashboard filter configs, field mappings,
 *      and FiltersHeader layout — keeps filter logic out of page components
 * 
 * Filter Configuration Layers:
 * 1. API/Data Layer: dashboardBaseFilters
 *    - Defines available filters (Company, Investor, Project)
 *    - Options are populated at runtime from summary.tableRows
 * 
 * 2. Filter Buttons Layer: dashboardFiltersHeaderConfig
 *    - Controls FiltersHeader component (dropdown-2 style)
 *    - Enables all three filters
 * 
 * Steps:
 * 1. Define DashboardTableItem type for the table rows in the summary
 * 2. Define field map connecting filter keys to data properties
 * 3. Define base filter configs (without options — populated at runtime)
 * 4. Define FiltersHeader layout config
 */

import type { FilterConfig } from "@/features/filters-param/filtering-feature/components/filter-types"
import type { FiltersHeaderConfig } from "@/features/filters-param/components/filters-header-config"

//////////////////////////////////
// Table Item Type
//////////////////////////////////

/**
 * Shape of each row in `summary.tableRows`
 * WHY: Typed access when deriving filter options from table data
 * HOW: Mirrors the shape returned by GET /api/dashboard
 */
export interface DashboardTableItem {
  id: string
  created_at: string
  company: string
  investor: string
  project: string
}

//////////////////////////////////
// Field Mapping
//////////////////////////////////

/**
 * Maps filter keys to DashboardTableItem property names
 * WHY: Generic filter-options logic needs to know which field each filter reads
 * HOW: Object mapping filter key strings to DashboardTableItem keys
 */
export const dashboardFieldMap: Record<string, keyof DashboardTableItem> = {
  company: "company",
  investor: "investor",
  project: "project",
}

//////////////////////////////////
// Base Filter Configurations
//////////////////////////////////

/**
 * Base filter configs for the dashboard
 * WHY: Defines the three filterable dimensions without hardcoded options
 * HOW: Options are populated at runtime by useDashboardFilterOptions hook
 */
export const dashboardBaseFilters: FilterConfig[] = [
  {
    key: "company",
    label: "Company",
    type: "multi-select",
  },
  {
    key: "investor",
    label: "Investor",
    type: "multi-select",
  },
  {
    key: "project",
    label: "Project",
    type: "multi-select",
  },
]

//////////////////////////////////
// Filters Header Configuration
//////////////////////////////////

/**
 * Controls the FiltersHeader component layout for the dashboard
 * WHY: Determines which filter UI style and which filters are visible
 * HOW: Uses dropdown-2 style (DropdownSearchBar + DropdownFilters),
 *      search is disabled since the dashboard is aggregated data
 */
export const dashboardFiltersHeaderConfig: FiltersHeaderConfig = {
  filterType: "dropdown-2",
  showSearch: false,
  showColumnOptions: false,
  showIndependentDateSelect: false,
  enabledFilterKeys: ["company", "investor", "project"],
  dropdownWidth: "w-[calc(100vw-2rem)] md:w-[400px]",
}
