/**
 * Dashboard Summary Fetch Handler
 * 
 * Purpose: Async function that fetches the filtered dashboard summary from the API
 * Used in: useDashboardSummary TanStack Query hook (queryFn)
 * Why: Separates data-fetching logic from the React hook so it can be
 *      tested independently and keeps the hook file slim
 * 
 * Steps:
 * 1. Build URLSearchParams from the DashboardFilters object
 * 2. Call GET /api/dashboard with the query string
 * 3. Parse and return the JSON response as DashboardSummary
 */

import type { DashboardFilters } from "./key-factory"
import type { DashboardSummary } from "@/hooks/useDashboard"

//////////////////////////////////
// Fetch Function
//////////////////////////////////

/**
 * Fetches a pre-aggregated dashboard summary, optionally filtered
 * WHY: TanStack queryFn needs a plain async function returning data
 * HOW: Converts filter arrays to comma-separated query params,
 *      calls the API, and returns the typed summary
 * @param {DashboardFilters} [filters] - Optional active filters
 * @returns {Promise<DashboardSummary>} Aggregated dashboard data
 */
export async function fetchDashboardSummary(
  filters?: DashboardFilters
): Promise<DashboardSummary> {
  // Build query string from active filters
  // Uses ";;" delimiter to match useUrlFilters — values can contain literal commas
  const params = new URLSearchParams()
  if (filters?.company?.length)  params.append("company",  filters.company.join(";;"))
  if (filters?.investor?.length) params.append("investor", filters.investor.join(";;"))
  if (filters?.project?.length)  params.append("project",  filters.project.join(";;"))

  const qs = params.toString()
  const url = `/api/dashboard${qs ? `?${qs}` : ""}`

  // Fetch from API
  const res = await fetch(url, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || "Failed to fetch dashboard summary")
  }

  return res.json() as Promise<DashboardSummary>
}
