/**
 * Range Quick Select List Component
 * 
 * Purpose: Displays quick-select list for range filters (date/number)
 * Used in: DropdownFilter component for range filters with showQuickSelect enabled
 * Why: Provides quick selection of values separate from range inputs
 */

'use client'

import * as React from "react"
import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
import type { FilterConfig } from "../../filter-types"

//////////////////////////////////
// Type Definitions
//////////////////////////////////

interface RangeQuickSelectListProps {
  /**
   * Filter configuration
   * WHY: Provides options and showQuickSelect flag
   * HOW: Used to determine if list should be shown and what options to display
   */
  filter: FilterConfig
  
  /**
   * Currently selected values
   * WHY: Tracks which options are selected
   * HOW: Used to highlight selected options
   */
  selectedValues: string[]
  
  /**
   * Callback when option is toggled
   * WHY: Updates selection state
   * HOW: Called with the option value when clicked
   */
  onToggle: (value: string) => void
  
  /**
   * Sort direction
   * WHY: Controls how options are sorted
   * HOW: 'asc' for ascending, 'desc' for descending
   */
  sortDirection?: 'asc' | 'desc'
  
  /**
   * Whether to display initial count alongside count
   * WHY: Show both count and initialCount in format "count / initialCount"
   * HOW: If true, displays "count / initialCount"; if false, displays only "count"
   * Default: false
   */
  showInitialCount?: boolean
}

//////////////////////////////////
// Component Implementation
//////////////////////////////////

/**
 * RangeQuickSelectList component - quick-select list for range filters
 * WHY: Provides quick selection of values separate from range inputs
 * HOW: Renders list of options with checkboxes, labels, and count badges
 * @param {RangeQuickSelectListProps} props - Component props
 * @returns {React.ReactElement | null} Quick-select list or null if not enabled
 */
export function RangeQuickSelectList({
  filter,
  selectedValues,
  onToggle,
  sortDirection = 'asc',
  showInitialCount = false
}: RangeQuickSelectListProps) {
  // Don't render if quick-select is not enabled or no options
  if (!filter.showQuickSelect || !filter.options || filter.options.length === 0) {
    return null
  }

  // Sort options based on filter type and sort direction
  const sortedOptions = React.useMemo(() => {
    const isNumberField = filter.type === "number-range"
    const isDateField = filter.type === "date-range"
    
    let sorted = [...filter.options!].sort((a, b) => {
      // First priority: selected items come first
      const aSelected = selectedValues.includes(a.value)
      const bSelected = selectedValues.includes(b.value)
      
      if (aSelected && !bSelected) return -1
      if (!aSelected && bSelected) return 1
      
      // Second priority: sort by value type
      if (isNumberField) {
        const aValue = parseFloat(a.value)
        const bValue = parseFloat(b.value)
        if (!isNaN(aValue) && !isNaN(bValue)) {
          return aValue - bValue
        }
      } else if (isDateField) {
        // Handle date sorting
        return a.value.localeCompare(b.value)
      }
      
      // Default: alphabetical
      return a.value.toLowerCase().localeCompare(b.value.toLowerCase())
    })
    
    // Apply sort direction
    if (sortDirection === 'desc') {
      const selectedItems = sorted.filter(opt => selectedValues.includes(opt.value))
      const unselectedItems = sorted.filter(opt => !selectedValues.includes(opt.value))
      return [...selectedItems, ...unselectedItems.reverse()]
    }
    
    return sorted
  }, [filter.options, filter.type, selectedValues, sortDirection])

  return (
    <div className="border-t border-border pt-3">
      <div className="mb-3 text-xs font-medium text-muted-foreground px-3">
        Quick Select
      </div>
      <div className="max-h-48 overflow-y-auto px-3 pb-3">
        <div className="space-y-1">
          {sortedOptions.map((option) => {
            const isSelected = selectedValues.includes(option.value)
            
            const isDisabled = (option.count ?? 0) === 0
            
            return (
              <div
                key={option.value}
                className={cn(
                  "flex items-center py-1 px-2 rounded-l-md",
                  isDisabled
                    ? "cursor-not-allowed opacity-50"
                    : "cursor-pointer",
                  isSelected
                    ? "bg-gradient-to-r from-tertiary/20 to-transparent"
                    : !isDisabled && "hover:bg-gradient-to-r from-tertiary/10 to-transparent"
                )}
                onClick={() => !isDisabled && onToggle(option.value)}
              >
                {/* Checkbox */}
                <div
                  className={cn(
                    "w-4 h-4 border rounded mr-3 flex items-center justify-center",
                    isSelected
                      ? "bg-tertiary/80 dark:bg-tertiary/20 border-tertiary/30 dark:border-tertiary"
                      : isDisabled
                      ? "border-muted-foreground/30 bg-muted"
                      : "border-border"
                  )}
                >
                  {isSelected && (
                    <Check size={12} className="text-tertiary-foreground" />
                  )}
                </div>
                
                {/* Option label */}
                <span
                  className={cn(
                    "truncate flex-grow text-left text-xs",
                    isSelected
                      ? "font-medium text-tertiary"
                      : isDisabled
                      ? "text-muted-foreground"
                      : "text-foreground"
                  )}
                >
                  {option.label}
                </span>
                
                {/* Count badge */}
                {option.count !== undefined && (
                  <div className="ml-2">
                    <span
                      className={cn(
                        "text-xs px-3 py-1 rounded-full",
                        isDisabled
                          ? "bg-muted text-muted-foreground"
                          : isSelected
                          ? "bg-tertiary text-tertiary-foreground"
                          : "bg-green-500/10 text-green-500 border border-green-500/20"
                      )}
                    >
                      {showInitialCount && option.initialCount !== undefined
                        ? `${option.count} / ${option.initialCount}`
                        : option.count}
                    </span>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
