/**
 * Status → color / display helpers
 *
 * - **Pipeline fallbacks:** hex + Tailwind maps use lowercase slugs matching seeded
 *   `project_statuses.name` when a row has no `color_bg` / `color_text`.
 * - **StatusBadge:** `getStatusBadgeStyle` + `getStatusDisplayName` cover allocation + generic strings.
 */

import { AllocationStatusEnum } from '@/lib/constants'
import { capitalizeAllFirstLetters } from '@/lib/utils'

/** Project pipeline → hex (inline-style badges, dropdown dots, Kanban fallbacks). */
export const projectStatusHexColors: Record<string, { bg: string; text: string }> = {
  'active construction': { bg: '#dbeafe', text: '#1e40af' },
  sold: { bg: '#dcfce7', text: '#166534' },
  'for sale': { bg: '#fef9c3', text: '#854d0e' },
  'pending purchase': { bg: '#ffedd5', text: '#9a3412' },
  'rental properties': { bg: '#f3e8ff', text: '#6b21a8' },
}

const projectStatusTwClasses: Record<string, string> = {
  'active construction': 'bg-blue-100 text-blue-800 border-blue-200',
  sold: 'bg-green-100 text-green-800 border-green-200',
  'for sale': 'bg-yellow-100 text-yellow-800 border-yellow-200',
  'pending purchase': 'bg-orange-100 text-orange-800 border-orange-200',
  'rental properties': 'bg-purple-100 text-purple-800 border-purple-200',
}

const allocationStatusTwClasses: Record<string, string> = {
  [AllocationStatusEnum.ACTIVE]: 'bg-green-100 text-green-800 border-green-200',
  [AllocationStatusEnum.INACTIVE]: 'bg-red-100 text-red-800 border-red-200',
}

const genericStatusTwClasses: Record<string, string> = {
  completed: 'bg-green-100 text-green-800 border-green-200',
  paid: 'bg-green-100 text-green-800 border-green-200',
  pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  failed: 'bg-red-100 text-red-800 border-red-200',
  overdue: 'bg-red-100 text-red-800 border-red-200',
  'in progress': 'bg-blue-100 text-blue-800 border-blue-200',
  'in-progress': 'bg-blue-100 text-blue-800 border-blue-200',
  cancelled: 'bg-gray-100 text-gray-800 border-gray-200',
}

const DEFAULT_TW_CLASSES = 'bg-gray-100 text-gray-800 border-gray-200'

/**
 * Tailwind badge classes for a status string (pipeline name, allocation, or generic).
 * Used by `StatusBadge` / table status column.
 */
export function getStatusBadgeStyle(status: string): string {
  const s = status.toLowerCase().trim()
  return (
    projectStatusTwClasses[s] ??
    allocationStatusTwClasses[s] ??
    genericStatusTwClasses[s] ??
    DEFAULT_TW_CLASSES
  )
}

/**
 * Human-readable label for table/badge status text.
 * Used by `StatusBadge` and anywhere a short string needs title-style casing.
 */
export function getStatusDisplayName(status: string): string {
  const t = status.trim()
  if (!t) return ''
  return capitalizeAllFirstLetters(t)
}
