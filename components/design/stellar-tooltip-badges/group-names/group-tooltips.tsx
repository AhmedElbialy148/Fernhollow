'use client'

/**
 * Group Tooltips Component
 * 
 * Purpose: Render tooltips for group name lists
 * Used in: Components that need to display tooltip overlays for groups of names
 * Why: Separates tooltip rendering logic from main components for better maintainability
 * 
 * Implementation Steps:
 * 1. Create group list tooltip with triangle pointer
 * 2. Handle tooltip positioning and styling
 * 3. Provide consistent tooltip appearance
 * 4. Support responsive design
 */

import { createPortal } from 'react-dom'

/**
 * Group tooltip data interface
 * @interface GroupTooltipData
 */
interface GroupTooltipData {
  show: boolean
  names: string[]
  x: number
  y: number
}

/**
 * Group tooltips component props interface
 * @interface GroupTooltipsProps
 */
interface GroupTooltipsProps {
  groupTooltipData: GroupTooltipData
  title?: string
}

/**
 * Group tooltips component
 * @param {GroupTooltipsProps} props - Component props
 * @returns {JSX.Element} Tooltip overlays
 */
export default function GroupTooltips({ 
  groupTooltipData,
  title = "Remaining Items:"
}: GroupTooltipsProps) {
  if (!groupTooltipData.show) {
    return null
  }

  /**
   * Portal to `document.body` so `position: fixed` matches viewport coords from
   * `getBoundingClientRect()`. Table rows use `transform` for virtualization; without a
   * portal, fixed tooltips are positioned relative to that ancestor and appear offset.
   */
  return createPortal(
    <div
      className="fixed z-[100] bg-gray-900 text-white text-xs rounded-md px-3 py-2 shadow-lg pointer-events-none"
      style={{
        left: groupTooltipData.x,
        top: groupTooltipData.y,
        transform: 'translateY(-50%)',
      }}
    >
      <div className="absolute left-0 top-1/2 -translate-x-full -translate-y-1/2">
        <div className="h-0 w-0 border-y-4 border-r-4 border-transparent border-r-gray-900" />
      </div>

      <div className="mb-1 font-medium">{title}</div>
      <ul className="space-y-1">
        {groupTooltipData.names.map((name, index) => (
          <li key={index} className="text-gray-300">
            • {name}
          </li>
        ))}
      </ul>
    </div>,
    document.body
  )
} 