/**
 * Dashboard Summary Query Hook
 * 
 * Purpose: TanStack Query hook that returns the dashboard summary with loading/error states
 * Used in: features/dashboard/index.tsx (DashboardPageContent)
 * Why: Provides reactive data fetching — auto-refetches when filters change
 *      because the filters are part of the query key
 * 
 * Steps:
 * 1. Accept optional DashboardFilters
 * 2. Build a query key that includes the filters (via key factory)
 * 3. Call fetchDashboardSummary as the queryFn
 * 4. Return { data, isLoading, error } to the consumer
 */

'use client'

import { useQuery } from "@tanstack/react-query"
import { dashboardKeys } from "./key-factory"
import { fetchDashboardSummary } from "./handler"
import type { DashboardFilters } from "./key-factory"

//////////////////////////////////
// Hook
//////////////////////////////////

/**
 * Fetches and caches the dashboard summary, scoped by active filters
 * WHY: When the user toggles a Company/Investor/Project filter the URL changes,
 *      the filters object updates, the query key changes, and TanStack refetches
 * HOW: useQuery with filters embedded in the key
 * @param {DashboardFilters} [filters] - Active filter selections from URL
 * @returns TanStack UseQueryResult<DashboardSummary>
 */
export function useDashboardSummary(filters?: DashboardFilters) {
  return useQuery({
    queryKey: dashboardKeys.summary(filters),
    queryFn: () => fetchDashboardSummary(filters),
    staleTime: 5 * 60 * 1000, // 5 minutes — summary is expensive, cache aggressively
  })
}
