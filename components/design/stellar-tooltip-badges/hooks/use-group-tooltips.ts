/**
 * Use Group Tooltips Hook
 * 
 * Purpose: State management hook for group name tooltips
 * Used in: Components that need to show tooltips for groups of names (clients, projects, etc.)
 * Why: Separates tooltip logic from UI components for better reusability and maintainability
 * 
 * Implementation Steps:
 * 1. Create state for group tooltip data
 * 2. Provide functions to handle mouse enter/leave events
 * 3. Manage tooltip visibility and positioning
 * 4. Handle tooltip content generation
 */

import { useState, useCallback } from 'react'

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
 * Use group tooltips hook return interface
 * @interface UseGroupTooltipsReturn
 */
interface UseGroupTooltipsReturn {
  groupTooltipData: GroupTooltipData
  handleGroupMouseEnter: (remainingNames: string[], event: React.MouseEvent) => void
  handleGroupMouseLeave: () => void
}

/**
 * Hook for managing group tooltip state and interactions
 * @returns {UseGroupTooltipsReturn} Object containing tooltip state and handlers
 */
export function useGroupTooltips(): UseGroupTooltipsReturn {
  ///////////////////////
  // Group tooltip state management
  // Reason: Track group tooltip visibility, content, and position
  // How it helps: Provides centralized state for group tooltip display
  const [groupTooltipData, setGroupTooltipData] = useState<GroupTooltipData>({
    show: false,
    names: [],
    x: 0,
    y: 0
  })

  ///////////////////////
  // Handle mouse enter for group tooltip
  // Reason: Show tooltip when hovering over "+X more" text
  // Using useCallback to provide stable function reference and prevent unnecessary re-renders
  // How it helps: Without useCallback, this function would be recreated on every render,
  // causing the elements to receive new onMouseEnter props and potentially re-render
  const handleGroupMouseEnter = useCallback((remainingNames: string[], event: React.MouseEvent) => {
    const rect = event.currentTarget.getBoundingClientRect()

    setGroupTooltipData({
      show: true,
      names: remainingNames,
      /** Viewport X: tooltip sits just to the right of the “+N more” trigger. */
      x: rect.right + 10,
      /** Viewport Y: vertical center of trigger (pairs with translateY(-50%) on the tooltip). */
      y: rect.top + rect.height / 2,
    })
  }, [])

  ///////////////////////
  // Handle mouse leave for group tooltip
  // Reason: Hide tooltip when mouse leaves "+X more" text
  // Using useCallback to provide stable function reference
  // How it helps: Prevents unnecessary re-renders of the elements
  const handleGroupMouseLeave = useCallback(() => {
    setGroupTooltipData(prev => ({ ...prev, show: false }))
  }, [])

  return {
    groupTooltipData,
    handleGroupMouseEnter,
    handleGroupMouseLeave
  }
} 