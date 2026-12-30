/**
 * Dropdown Select Component
 * 
 * Purpose: Reusable dropdown component with search, checkboxes, and configurable options
 * Used in: Dashboard page for user filtering, and other pages requiring multi-select dropdowns
 * Why: Provides consistent UI pattern for filtering and selection across the application
 * 
 * Implementation Steps:
 * 1. Create configurable dropdown button with icon, text, and chevron
 * 2. Implement absolute positioned dropdown menu
 * 3. Add search functionality with debounced input
 * 4. Create checkbox list with select all/none options
 * 5. Handle keyboard navigation and accessibility
 * 6. Implement click outside to close functionality
 * 7. Optional creation flow: onRequestCreateForm (e.g. open modal, keeps search) or onCreateNew (async create, optional clear)
 * 8. Optional "New" badge rendering via isItemNew predicate supplied by parent
 */

'use client'

import { badgeTextColor } from '@/components/design/colored-badge'
import { useState, useRef, useEffect, useCallback } from 'react'
import { LucideIcon, ChevronDown, Search, Check, X } from 'lucide-react'
import { getNestedValue } from './utils/get-nested-value'
import { 
  getGroupValue, 
  groupItems, 
  getDisplayItems, 
  filterDisplayItems,
  type DropdownItem,
  type GroupedItem
} from './utils/grouping'
import { getItemCount } from './utils/get-count'

/**
 * Dropdown select props interface
 * @interface DropdownSelectProps
 */
interface DropdownSelectProps {
  // Button configuration
  icon?: LucideIcon // Optional; omit for single-choice role-style dropdowns with no left icon
  buttonText: string
  placeholder?: string
  selectedText?: string // Text to use in selection count (e.g., "scopes", "items")
  /**
   * When true, closes the dropdown menu after an item is selected.
   * Defaults to false for multi-select usability. Single-choice always closes.
   */
  closeOnSelect?: boolean
  /** When true, clicking outside the dropdown closes it. Default true. Set to false when a modal may open from the dropdown. */
  closeOnClickOutside?: boolean
  /**
   * When search has no matches, opens an external flow (e.g. modal). Does not show a loading state
   * and does not clear the search. Takes precedence over `onCreateNew` when both are passed.
   */
  onRequestCreateForm?: (query: string) => void
  /**
   * Optional async create when search yields no results. Menu stays open; search is cleared after
   * the callback unless `clearSearchAfterCreate` is false.
   */
  onCreateNew?: (query: string) => Promise<void> | void
  /** When using `onCreateNew`, whether to clear the search after it resolves. Default true. */
  clearSearchAfterCreate?: boolean
  /**
   * Optional predicate that determines whether a given item should display
   * a "New" badge. This allows the parent to control ephemeral "newness"
   * (e.g., time-based TTL) without mutating labels.
   */
  isItemNew?: (item: DropdownItem) => boolean
  showSelectedItems?: boolean // Show selected items as comma-separated list in button (when not all selected)
  
  // Data and selection
  items: DropdownItem[]
  selectedItems: DropdownItem[]
  onSelectionChange: (items: DropdownItem[]) => void
  
  // Search configuration
  searchPlaceholder?: string
  searchable?: boolean
  
  // Display configuration
  maxHeight?: string
  width?: string
  disabled?: boolean
  showItemCount?: boolean // Show count indicator next to each item
  showCheckboxes?: boolean // Show checkboxes next to items (default: true)
  countBy?: string | ((item: DropdownItem) => any) // Property to count by, or function to get count value
  groupBy?: string | ((item: DropdownItem) => any) // Property to group by, or function to get group value
  getLabelClassName?: (item: DropdownItem) => string // Function to get custom className for item labels
  singleChoice?: boolean // Allow only one item to be selected at a time
  hideTopButtons?: boolean // Hide "Select All" and "Clear All" buttons
  /**
   * When false, the open list keeps the parent `items` order after filtering (no A–Z sort).
   * Use for ordered domains (e.g. project statuses by `sort_order`). Default true.
   */
  sortFilteredByLabel?: boolean

  // Custom styling
  className?: string
  buttonClassName?: string
  menuClassName?: string
}

/**
 * Reusable dropdown select component with search and multi-select functionality
 * @param {DropdownSelectProps} props - Component configuration props
 * @returns {JSX.Element} Dropdown select component
 */
export default function DropdownSelect({
  icon: Icon,
  buttonText,
  placeholder = 'Select items...',
  selectedText,
  closeOnSelect = false,
  closeOnClickOutside = true,
  onRequestCreateForm,
  onCreateNew,
  clearSearchAfterCreate = true,
  isItemNew,
  showSelectedItems = false,
  items,
  selectedItems,
  onSelectionChange,
  searchPlaceholder = 'Search...',
  searchable = true,
  maxHeight = '300px',
  width = '300px',
  disabled = false,
  showItemCount = false,
  showCheckboxes = true,
  countBy,
  groupBy,
  getLabelClassName,
  singleChoice = false,
  hideTopButtons = false,
  sortFilteredByLabel = true,
  className = '',
  buttonClassName = '',
  menuClassName = ''
}: DropdownSelectProps) {
  const showIcon = Icon != null
  ///////////////////////
  // State management for dropdown functionality
  const [isOpen, setIsOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [focusedIndex, setFocusedIndex] = useState(-1)
  const [creating, setCreating] = useState(false)
  
  ///////////////////////
  // Refs for DOM manipulation and accessibility
  const dropdownRef = useRef<HTMLDivElement>(null)
  /**
   * Whether to open upwards, and how tall the menu may be.
   *
   * The menu is `position: absolute` inside the trigger, so a field near the bottom of the
   * viewport pushed its options below the fold — and inside a slider, whose body is
   * `overflow-y-auto`, they were simply clipped and unreachable. Measured on open and kept
   * in step on scroll/resize.
   */
  const [placement, setPlacement] = useState<{ dropUp: boolean; maxHeightPx: number | null }>({
    dropUp: false,
    maxHeightPx: null,
  })
  const searchInputRef = useRef<HTMLInputElement>(null)
  const itemRefs = useRef<(HTMLDivElement | null)[]>([])

  ///////////////////////
  // Group items based on groupBy prop
  // Reason: Combine items with same group value into single display items
  const groupedItemsMap = groupItems(items, groupBy, getNestedValue)

  ///////////////////////
  // Get group value helper function
  // Reason: Wrapper to pass groupBy to utility function
  const getGroupValueForItem = (item: DropdownItem): any => {
    return getGroupValue(item, groupBy, getNestedValue)
  }

  ///////////////////////
  // Get display items (grouped or ungrouped)
  // Reason: Return items to display in dropdown
  const displayItems = getDisplayItems(items, groupedItemsMap)

  ///////////////////////
  // Filter items based on search term
  // Reason: Need to show only matching items when user searches
  const filteredItems = filterDisplayItems(
    displayItems,
    searchTerm,
    groupedItemsMap,
    getGroupValueForItem,
    sortFilteredByLabel
  )

  ///////////////////////
  // Get count for an item
  // Reason: Calculate how many items in data match this item
  const getItemCountForDisplay = (item: DropdownItem): number => {
    return getItemCount(
      item,
      showItemCount,
      items,
      countBy,
      !!groupBy,
      groupedItemsMap,
      getGroupValueForItem,
      getNestedValue
    )
  }

  ///////////////////////
  // Handle item selection/deselection
  // Reason: Toggle selection state and notify parent component
  const handleItemToggle = useCallback((item: DropdownItem) => {
    // Single choice mode: only allow one selection at a time
    if (singleChoice) {
      const isSelected = selectedItems.some(selected => selected.id === item.id)
      if (isSelected) {
        // Deselect if already selected
        onSelectionChange([])
      } else {
        // Select only this item
        onSelectionChange([item])
      }
      // Close on select for single-choice UX
      setIsOpen(false)
      return
    }

    // If grouped, toggle all items in the group
    if (groupBy && groupedItemsMap) {
      const groupKey = JSON.stringify(getGroupValueForItem(item))
      const group = groupedItemsMap.get(groupKey)
      
      if (group) {
        // Check if all items in group are selected
        const allGroupItemsSelected = group.items.every(groupItem =>
          selectedItems.some(selected => selected.id === groupItem.id)
        )
        
        if (allGroupItemsSelected) {
          // Deselect all items in group
          const groupItemIds = new Set(group.items.map(i => i.id))
          onSelectionChange(selectedItems.filter(selected => !groupItemIds.has(selected.id)))
        } else {
          // Select all items in group that aren't already selected
          const groupItemIds = new Set(selectedItems.map(s => s.id))
          const newItems = group.items.filter(groupItem => !groupItemIds.has(groupItem.id))
          onSelectionChange([...selectedItems, ...newItems])
        }
        if (closeOnSelect) {
          setIsOpen(false)
        }
        return
      }
    }
    
    // Default behavior for ungrouped items
    const isSelected = selectedItems.some(selected => selected.id === item.id)
    
    if (isSelected) {
      onSelectionChange(selectedItems.filter(selected => selected.id !== item.id))
    } else {
      onSelectionChange([...selectedItems, item])
    }
    if (closeOnSelect) {
      setIsOpen(false)
    }
  }, [selectedItems, onSelectionChange, groupBy, groupedItemsMap, singleChoice, closeOnSelect])

  ///////////////////////
  // Handle select all/none functionality
  // Reason: Provide convenient bulk selection options
  const handleSelectAll = useCallback(() => {
    onSelectionChange([...items])
  }, [items, onSelectionChange])

  const handleSelectNone = useCallback(() => {
    onSelectionChange([])
  }, [onSelectionChange])

  ///////////////////////
  // Keyboard navigation handlers
  // Reason: Improve accessibility and user experience
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (!isOpen) return

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setFocusedIndex(prev => Math.min(prev + 1, filteredItems.length - 1))
        break
      case 'ArrowUp':
        e.preventDefault()
        setFocusedIndex(prev => Math.max(prev - 1, -1))
        break
      case 'Enter':
        e.preventDefault()
        if (focusedIndex >= 0 && focusedIndex < filteredItems.length) {
          handleItemToggle(filteredItems[focusedIndex])
        }
        break
      case 'Escape':
        setIsOpen(false)
        break
    }
  }, [isOpen, focusedIndex, filteredItems, handleItemToggle])

  ///////////////////////
  // Click outside to close dropdown
  // Reason: Standard UX pattern for dropdowns
  useEffect(() => {
    if (!closeOnClickOutside) return

    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
        setSearchTerm('')
        setFocusedIndex(-1)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [closeOnClickOutside])

  ///////////////////////
  // Focus search input when dropdown opens
  // Reason: Improve UX by allowing immediate typing
  useEffect(function positionMenuWithinViewport() {
    if (!isOpen) return

    const GAP = 8 // breathing room from the viewport edge
    const preferred = parseInt(String(maxHeight), 10) || 300

    const measure = () => {
      const trigger = dropdownRef.current
      if (!trigger) return
      const rect = trigger.getBoundingClientRect()
      const below = window.innerHeight - rect.bottom - GAP
      const above = rect.top - GAP
      // Flip only when it genuinely helps: there must be too little room below AND more
      // room above, otherwise flipping just moves the problem.
      const dropUp = below < Math.min(preferred, 200) && above > below
      const available = Math.max(120, Math.floor(dropUp ? above : below))
      setPlacement({ dropUp, maxHeightPx: Math.min(preferred, available) })
    }

    measure()
    window.addEventListener('resize', measure)
    // `true` for the capture phase, so scrolling any ancestor (the slider body) re-measures.
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [isOpen, maxHeight])

  useEffect(() => {
    if (isOpen && searchable && searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }, [isOpen, searchable])

  ///////////////////////
  // Scroll focused item into view
  // Reason: Ensure keyboard navigation is visible
  useEffect(() => {
    if (focusedIndex >= 0 && itemRefs.current[focusedIndex]) {
      itemRefs.current[focusedIndex]?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth'
      })
    }
  }, [focusedIndex])

  ///////////////////////
  // Toggle dropdown open/close
  // Reason: Handle button click to show/hide dropdown
  const toggleDropdown = () => {
    if (disabled) return
    setIsOpen(!isOpen)
    if (!isOpen) {
      setSearchTerm('')
      setFocusedIndex(-1)
    }
  }

  ///////////////////////
  // Get display text for button
  // Reason: Show selected items count or placeholder text
  const getButtonText = () => {
    if (selectedItems.length === 0) return buttonText

    // Single choice: always show the selected item's label (never "All X are selected")
    if (singleChoice && selectedItems.length > 0) {
      return selectedItems[0].label
    }
    
    const totalItems = items.length
    const selectedCount = selectedItems.length
    
    // If showSelectedItems is enabled and not all items are selected
    if (showSelectedItems && selectedCount < totalItems && selectedCount > 0) {
      const itemLabels = selectedItems.map(item => item.label).join(', ')
      return itemLabels
    }
    
    // If selectedText is provided, use custom formatting
    if (selectedText) {
      if (selectedCount === totalItems) {
        return `All ${selectedText} are selected`
      }
      return `${selectedCount}/${totalItems} ${selectedText} selected`
    }
    
    // Default behavior when selectedText is not provided
    if (selectedItems.length === 1) return selectedItems[0].label
    return `${selectedItems.length} selected`
  }

  return (
    <div ref={dropdownRef} className={`relative ${className}`}>
      {/* Dropdown Button */}
      <button
        style={{
          boxShadow: '0 0 10px 0 rgba(0, 0, 0, 0.025)',
          width: width,
        }}
        type="button"
        onClick={toggleDropdown}
        disabled={disabled}
        className={`cursor-pointer
          flex items-center gap-2 px-3 py-2 border border-foreground/10 rounded-sm
           text-left text-sm font-medium
           bg-background/40 dark:bg-[rgba(255,255,255,0.025)]
           text-foreground placeholder-foreground/30
           focus:outline-none focus:border-tertiary focus:ring-1 focus:ring-tertiary/50
           disabled:opacity-50 disabled:cursor-not-allowed hover:bg-primary/10
           transition-all
           min-h-[46px]
          ${buttonClassName}
        `}
      >
        {showIcon && <Icon className={`w-4 h-4 text-foreground shrink-0 ${isOpen ? 'text-tertiary' : ''}`} />}
        {/* Badge for selected item in button (when colors exist), else plain text */}
        {singleChoice && selectedItems.length > 0 && (selectedItems[0].color_bg || selectedItems[0].color_text) ? (
          <span
            className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-medium truncate shrink"
            style={{
              backgroundColor: selectedItems[0].color_bg || 'var(--tertiary)',
              color: badgeTextColor(selectedItems[0].color_bg, selectedItems[0].color_text),
            }}
            title={selectedItems[0].label}
          >
            {selectedItems[0].label}
          </span>
        ) : (
        <span className={`flex-1 truncate text-foreground font-normal text-sm ${isOpen ? 'text-tertiary' : ''}`}>{getButtonText()}</span>
        )}
        <ChevronDown 
          className={`w-4 h-4 text-foreground/50 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-tertiary' : ''
          }`} 
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          className={`
            absolute left-0 rounded-sm shadow-lg
            ${placement.dropUp ? 'bottom-full mb-1' : 'top-full mt-1'}
            z-50 overflow-hidden border border-foreground/10
            bg-background
            ${menuClassName}
          `}
          style={{
            width,
            // Capped to the space actually available, so the menu is never taller than the
            // room it has and its last option always stays reachable.
            maxHeight: placement.maxHeightPx != null ? `${placement.maxHeightPx}px` : maxHeight,
          }}
        >
          {/* Search Bar */}
          {searchable && (
            <div className="p-3 border-b border-foreground/10">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder={searchPlaceholder}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-3 py-2 text-sm border border-foreground/10 rounded-sm bg-transparent
                           text-foreground placeholder-foreground/30
                           focus:outline-none focus:border-tertiary focus:ring-1 focus:ring-tertiary/50
                           transition-all"
                />
              </div>
            </div>
          )}

          {/* Select All/None Buttons */}
          {!hideTopButtons && (
            <div className="flex gap-2 p-2 border-b border-foreground/10">
              <button
                type="button"
                onClick={handleSelectAll}
                className="cursor-pointer text-sm text-primary hover:text-gray-500 hover:underline font-medium"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={handleSelectNone}
                className="cursor-pointer text-sm text-gray-600 hover:text-gray-500 hover:underline font-medium"
              >
                Clear All
              </button>
            </div>
          )}

          {/* Items List */}
          <div 
            className="overflow-y-auto"
            // Hardcoded `max-h-[300px]` here would win over the measured cap on the
            // wrapper, so the list scrolls within whatever height the wrapper allows.
            style={{
              maxHeight:
                placement.maxHeightPx != null ? `${placement.maxHeightPx - 60}px` : '300px',
            }}
            onKeyDown={handleKeyDown}
            tabIndex={-1}
          >
            {filteredItems.length === 0 ? (
              <div className="p-3 text-sm text-gray-500 text-center space-y-2">
                <div>No items found</div>
                {searchable && searchTerm.trim().length > 0 && !disabled && onRequestCreateForm && (
                  <button
                    type="button"
                    className="cursor-pointer inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-sm
                               bg-tertiary/20 hover:bg-tertiary/30 text-foreground border border-foreground/10"
                    onClick={() => onRequestCreateForm(searchTerm.trim())}
                  >
                    {`Add "${searchTerm.trim()}"`}
                  </button>
                )}
                {searchable &&
                  !onRequestCreateForm &&
                  onCreateNew &&
                  searchTerm.trim().length > 0 &&
                  !disabled && (
                  <button
                    type="button"
                    className="cursor-pointer inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-sm
                               bg-tertiary/20 hover:bg-tertiary/30 text-foreground border border-foreground/10
                               disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={creating}
                    onClick={async () => {
                      try {
                        setCreating(true)
                        await onCreateNew(searchTerm.trim())
                        if (clearSearchAfterCreate) {
                          setSearchTerm('')
                        }
                      } finally {
                        setCreating(false)
                      }
                    }}
                  >
                    {creating ? 'Creating...' : `Create "${searchTerm.trim()}"`}
                  </button>
                )}
              </div>
            ) : (
              filteredItems.map((item, index) => {
                // For grouped items, check if all items in group are selected
                let isSelected = false
                if (groupBy && groupedItemsMap) {
                  const groupKey = JSON.stringify(getGroupValueForItem(item))
                  const group = groupedItemsMap.get(groupKey)
                  if (group) {
                    isSelected = group.items.every(groupItem =>
                      selectedItems.some(selected => selected.id === groupItem.id)
                    )
                  }
                } else {
                  isSelected = selectedItems.some(selected => selected.id === item.id)
                }
                
                const isFocused = index === focusedIndex
                
                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[index] = el
                    }}
                    onClick={() => handleItemToggle(item)}
                    className={`
                      flex items-center gap-3 px-3 py-2 cursor-pointer text-sm
                      hover:bg-tertiary/10 transition-all duration-200 
                      ${isFocused ? 'bg-gray-50' : ''}
                      ${isSelected ? 'bg-tertiary/30 text-foreground' : 'text-foreground dark:text-gray-400'}
                    `}
                  >
                    {/* Checkbox */}
                    {showCheckboxes && (
                      <div className={`
                        w-4 h-4 border-2 rounded flex items-center justify-center
                        ${isSelected 
                          ? 'bg-tertiary/30 border-tertiary/30' 
                          : 'border-[rgba(0,0,0,0.2)] dark:border-[rgba(255,255,255,0.2)]'
                        }
                      `}>
                        {isSelected && <Check className="w-3 h-3 text-foreground" />}
                      </div>
                    )}
                    
                    {/* Badge or plain label for item */}
                    {(item.color_bg || item.color_text) ? (
                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-medium truncate ${getLabelClassName ? getLabelClassName(item) : ''}`}
                        style={{
                          backgroundColor: item.color_bg || 'var(--tertiary)',
                          color: badgeTextColor(item.color_bg, item.color_text),
                        }}
                        title={item.label}
                      >
                        {item.label}
                      </span>
                    ) : (
                    <span className={`flex-1 truncate ${getLabelClassName ? getLabelClassName(item) : ''}`}>
                      {item.label}
                    </span>
                    )}

                    {/* Optional "New" badge rendered via predicate from parent */}
                    {isItemNew?.(item) ? (
                      <span className="ml-2 text-[10px] px-1 py-0.5 rounded bg-green-100 text-green-700 border border-green-200
                      dark:bg-green-900 dark:text-green-100 dark:border-green-800">
                        Just added
                      </span>
                    ) : null}
                    
                    {/* Count Indicator */}
                    {showItemCount && (
                      <span className="flex-shrink-0 px-2 py-0.5 text-xs font-medium text-gray-600 bg-gray-100 rounded-full">
                        {getItemCountForDisplay(item)}
                      </span>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
} 