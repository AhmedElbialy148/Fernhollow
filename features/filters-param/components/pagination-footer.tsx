/**
 * Pagination Footer Component
 * 
 * Purpose: Reusable component for pagination UI
 * Used in: Pages that need pagination below content
 * Why: Provides consistent pagination UI structure
 */

import { PaginationWrapper } from "../pagination-feature/components"
import type { PaginationConfig } from "../pagination-feature/types"

interface PaginationFooterProps {
  totalItems: number
  config: PaginationConfig
  title?: string
}

/**
 * PaginationFooter component - renders pagination UI
 * WHY: Provides consistent pagination layout
 * HOW: Renders pagination wrapper with title
 */
export function PaginationFooter({
  totalItems,
  config,
  title = "Pagination",
}: PaginationFooterProps) {
  return (
    <div className="space-y-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      <PaginationWrapper
        totalItems={totalItems}
        config={config}
      />
    </div>
  )
}
