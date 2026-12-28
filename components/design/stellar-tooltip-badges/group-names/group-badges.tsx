'use client'
/**
 * Group Badges Component
 * 
 * Purpose: Display a group of names as badges with overflow handling and tooltips
 * Used in: Tables and components that need to show multiple related items (clients, projects, etc.)
 * Why: Provides consistent UI for displaying groups of related items with overflow handling
 * 
 * Implementation Steps:
 * 1. Display visible badges up to a limit
 * 2. Show "+X more" badge for overflow items
 * 3. Handle tooltip interactions for overflow items
 * 4. Support customizable styling and behavior
 */

import { useGroupTooltips } from '../hooks/use-group-tooltips'
import GroupTooltips from './group-tooltips'

/**
 * Group badges component props interface
 * @interface GroupBadgesProps
 */
interface GroupBadgesProps {
  names: string[]
  maxVisible?: number
  /** Applied to each visible badge; pair with `badgeWidthClassName` + truncation for fixed-width pills. */
  badgeClassName?: string
  /** Tailwind width class so long labels ellipsize (default 100px). */
  badgeWidthClassName?: string
  moreBadgeClassName?: string
  /** Plain text next to badges vs pill for "+N more". */
  overflowIndicator?: 'badge' | 'text'
  tooltipTitle?: string
  emptyText?: string
  containerClassName?: string
}

/**
 * Group badges component
 * @param {GroupBadgesProps} props - Component props
 * @returns {JSX.Element} Group badges with tooltips
 */
export default function GroupBadges({ 
  names,
  maxVisible = 2,
  badgeClassName = "inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-blue-100 text-blue-800",
  badgeWidthClassName = "w-[130px]",
  moreBadgeClassName = "inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-gray-100 text-gray-800 cursor-help",
  overflowIndicator = 'text',
  tooltipTitle = "Remaining Items:",
  emptyText = "—",
  containerClassName = "flex min-w-0 flex-wrap items-center gap-1",
}: GroupBadgesProps) {
  ///////////////////////
  // Group tooltip state management using custom hook
  const {
    groupTooltipData,
    handleGroupMouseEnter,
    handleGroupMouseLeave
  } = useGroupTooltips()

  ///////////////////////
  // Handle empty state
  if (!names || names.length === 0) {
    return (
      <div className="text-sm text-muted-foreground">
        {emptyText}
      </div>
    )
  }

  ///////////////////////
  // Calculate visible and remaining names
  const visibleNames = names.slice(0, maxVisible)
  const remainingNames = names.slice(maxVisible)
  const hasOverflow = remainingNames.length > 0

  return (
    <>
      <div className={containerClassName}>
        {visibleNames.map((name, index) => (
          <span
            key={index}
            className={`${badgeClassName} ${badgeWidthClassName} min-w-0 max-w-full shrink-0 overflow-hidden`}
            title={name}
          >
            <span className="min-w-0 flex-1 truncate">{name}</span>
          </span>
        ))}

        {hasOverflow &&
          (overflowIndicator === 'text' ? (
            <span
              className="shrink-0 cursor-help select-none text-xs text-muted-foreground"
              onMouseEnter={(e) => handleGroupMouseEnter(remainingNames, e)}
              onMouseLeave={handleGroupMouseLeave}
            >
              +{remainingNames.length} more
            </span>
          ) : (
            <span
              className={moreBadgeClassName}
              onMouseEnter={(e) => handleGroupMouseEnter(remainingNames, e)}
              onMouseLeave={handleGroupMouseLeave}
            >
              +{remainingNames.length} more
            </span>
          ))}
      </div>

      {/* Group Tooltips */}
      <GroupTooltips 
        groupTooltipData={groupTooltipData} 
        title={tooltipTitle}
      />
    </>
  )
} 