/**
 * Dashboard Query Key Factory
 * 
 * Purpose: Centralized query key generation for TanStack Query
 * Used in: useDashboardSummary hook and any future dashboard queries
 * Why: Stable, consistent query keys so TanStack Query can cache,
 *      invalidate, and auto-refetch when filter parameters change
 * 
 * Steps:
 * 1. Define DashboardFilters interface (the three filter dimensions)
 * 2. Define dashboardKeys factory with typed key generators
 */

//////////////////////////////////
// Filter Parameters
//////////////////////////////////

/**
 * Filter parameters accepted by the dashboard API
 * WHY: Typed filter shape so handler and hook stay in sync
 * HOW: Each field is an optional string array matching multi-select URL values
 */
export interface DashboardFilters {
  company?: string[]
  investor?: string[]
  project?: string[]
}

//////////////////////////////////
// Key Factory
//////////////////////////////////

/**
 * Query key factory for dashboard queries
 * WHY: Centralises key generation — prevents key mismatches across hooks
 * HOW: Filters are embedded in the key so TanStack auto-refetches on change
 */
export const dashboardKeys = {
  /** Base key for all dashboard queries */
  all: () => ["dashboard"] as const,

  /** Key for the aggregated summary, scoped by active filters */
  summary: (filters?: DashboardFilters) =>
    ["dashboard", "summary", filters] as const,
}
