/**
 * dashboard TanStack Query Exports
 * 
 * Purpose: Barrel file for all TanStack Query related code
 * Used in: features/dashboard/index.tsx
 * Why: Clean import paths — consumers import from one place
 */

export { QueryProvider } from "./query-provider"
export { dashboardKeys } from "./key-factory"
export { fetchDashboardSummary } from "./handler"
export { useDashboardSummary } from "./use-dashboard-summary"
export { useDashboardFilterOptions } from "./use-dashboard-filter-options"
export type { DashboardFilters } from "./key-factory"
