/**
 * Display formatters shared by the table configs and detail sliders.
 *
 * Two date functions, and picking the wrong one is a visible bug:
 *
 *   formatDate      an instant (created_at, updated_at) — rendered in the reader's own
 *                   timezone, which is what you want for "when did this happen".
 *   formatDateOnly  a Postgres DATE column (maturity, sale date, investment date) — a
 *                   calendar day with no time, rendered identically everywhere.
 *
 * Using `formatDate` on a DATE column shows the previous day for any reader west of
 * Greenwich, because "2026-09-11" parses as UTC midnight and New York renders that as
 * 10 September, 8pm. See the section note in `lib/utils.ts`.
 */

import { formatDateOnly as formatDateOnlyUtc } from '@/lib/utils'

/** Format currency values. */
export const formatCurrency = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return 'N/A'
  return `$${value.toLocaleString()}`
}

/** Format percentage values. */
export const formatPercentage = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return 'N/A'
  return `${(value * 100).toFixed(1)}%`
}

/**
 * Format a timestamp (`created_at`, `updated_at`) in the reader's local timezone.
 *
 * For a DATE column use {@link formatDateOnly} instead.
 */
export const formatDate = (value: string | null | undefined): string => {
  if (!value) return 'N/A'
  try {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return String(value)
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return String(value)
  }
}

/**
 * Format a Postgres DATE column. Same output in every timezone.
 *
 * @param placeholder - Shown when the value is empty or unparseable. Defaults to `'N/A'`.
 */
export const formatDateOnly = (
  value: string | null | undefined,
  placeholder = 'N/A',
): string => formatDateOnlyUtc(value) || placeholder
