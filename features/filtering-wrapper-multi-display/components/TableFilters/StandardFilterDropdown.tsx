/**
 * StandardFilterDropdown Component
 * 
 * Purpose: Standard filter dropdown UI for non-range filter columns
 * Used in: TableFilterDropdownOrchestrator for standard multi-select filtering
 * Why: Extracted reusable component for consistent filter dropdown UI
 * 
 * Features:
 * - Multi-select filtering with checkboxes
 * - Search functionality
 * - Virtualized option list for performance
 * - Active filters display with badges
 * - Sort controls
 * - Apply/Cancel buttons
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import { Check, X, ArrowUpDown } from 'lucide-react';
import { FixedSizeList as List } from 'react-window';
import { cn } from '@/lib/utils';
import {
  getFilterOptionLabel,
  isFilterBadgeCellValue,
  renderFilterOptionDisplay,
} from '../../utils/formatting/filter-option-display';

////////////////////////////////////
// Type Definitions
////////////////////////////////////

export interface FilterOption {
  value: string;
  rawValue: any;
  totalCount: number;
  columnIndependentCount: number;
  hasCount?: boolean;
}

interface StandardFilterDropdownProps {
  // Dropdown positioning
  dropdownRef: React.RefObject<HTMLDivElement | null>;
  isLastColumn: boolean;
  
  // Column info
  columnKey: string;
  columnName: string;
  
  // Filter state
  activeFilters: any[];
  pendingSelections: string[];
  isFilterActive: boolean;
  
  // Options
  filteredOptions: FilterOption[];
  isOptionsLoaded: boolean;
  
  // Search
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchTerm: string;
  onSearchChange: (value: string) => void;
  
  // Sort
  sortDirection: 'asc' | 'desc';
  onToggleSort: () => void;
  
  // Actions
  onToggleOption: (value: string) => void;
  onClearFilters: (apply?: boolean) => void;
  onRemoveFilter: (filterValue: string) => void;
  onApplyFilters: () => void;
  onCancel: () => void;
  
  // Display
  formatDisplayValue?: (value: any) => string;
  itemCounts: {
    selectedCount: number;
    availableCount: number;
  };
  
  // Configuration
  autoApplyDropdown?: boolean;
  showBadgesDropdown?: boolean;
  allActiveFilterColumns?: Record<string, any>;
  
  // Optional range filter content (for date, number, time fields)
  rangeFilterContent?: React.ReactNode;
}

////////////////////////////////////
// Component Implementation
////////////////////////////////////

/**
 * Standard filter dropdown component for multi-select filtering
 * Provides consistent UI for all non-range filter columns
 * 
 * @param {StandardFilterDropdownProps} props - Component props
 * @returns {JSX.Element} Complete filter dropdown UI
 */
export function StandardFilterDropdown({
  dropdownRef,
  isLastColumn,
  columnKey,
  columnName,
  activeFilters,
  pendingSelections,
  isFilterActive,
  filteredOptions,
  isOptionsLoaded,
  searchInputRef,
  searchTerm,
  onSearchChange,
  sortDirection,
  onToggleSort,
  onToggleOption,
  onClearFilters,
  onRemoveFilter,
  onApplyFilters,
  onCancel,
  formatDisplayValue,
  itemCounts,
  autoApplyDropdown = true,
  showBadgesDropdown = true,
  allActiveFilterColumns = {},
  rangeFilterContent
}: StandardFilterDropdownProps) {
  
  // Check if other columns have active filters
  const hasOtherColumnFilters = Object.entries(allActiveFilterColumns)
    .some(([key, values]) => {
      if (key === columnKey) return false;
      if (values === null || values === undefined) return false;
      if (Array.isArray(values)) return values.length > 0;
      if (typeof values === 'object') return true; // Handle date range filters
      return false;
    });

  const listContainerRef = useRef<HTMLDivElement>(null);
  const [listHeight, setListHeight] = useState(224);

  useLayoutEffect(() => {
    if (!isOptionsLoaded || filteredOptions.length === 0) return;
    const el = listContainerRef.current;
    if (!el) return;

    const updateHeight = () => {
      const h = Math.floor(el.getBoundingClientRect().height);
      if (h > 0) {
        setListHeight(Math.max(80, Math.min(h, 480)));
      }
    };

    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOptionsLoaded, filteredOptions.length]);

  return (
    <div
      ref={dropdownRef}
      className={`absolute z-30 mt-1 bg-background border border-border dark:border-border/50 rounded shadow-lg overflow-hidden w-[calc(100vw-2rem)] md:w-[400px] ${
        isLastColumn ? 'right-0' : 'left-0'
      }`}
    >
      {/* Header with title and sort controls */}
      <div className="p-3 border-b border-border dark:border-border/50 bg-tertiary/20 flex justify-between items-center">
        <div className="flex items-center">
          <h3 className="text-sm font-medium text-tertiary">Filter: {columnName}</h3>
          <span className="ml-2 px-1.5 py-0.5 text-xs bg-tertiary/20 text-tertiary rounded-full">
            {itemCounts.selectedCount}/{itemCounts.availableCount}
          </span>
        </div>
        <div className="flex items-center">
          <button
            onClick={onToggleSort}
            className="p-1 rounded-md hover:bg-primary-foreground/20 focus:outline-none"
            title={`Sort ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
          >
            <ArrowUpDown size={14} className={`text-tertiary transform ${sortDirection === 'desc' ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>
      
      {/* Active filters display */}
      {isFilterActive && showBadgesDropdown && (
        <div className="p-3 pb-2 bg-foreground/5 border-b border-border dark:border-border/50">
          <div className="flex items-center justify-between">
            <div className="text-xs mb-1 text-foreground">Active Filters:</div>
            <button 
              className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
              onClick={() => onClearFilters(true)}
            >
              Clear All
            </button>
          </div>
          <div className="mt-1 flex max-h-16 w-full min-w-0 flex-col gap-1 overflow-y-auto pr-1">
            {Array.isArray(activeFilters) ? (
              // Handle string array filters
              activeFilters.map((filter, index) => {
                // Find the raw value from filteredOptions to properly format the badge
                const option = filteredOptions.find(opt => opt.value === String(filter));
                const rawValue = option?.rawValue ?? filter;
                const formattedForBadge =
                  formatDisplayValue != null ? formatDisplayValue(rawValue) : undefined;
                const showEntityBadge =
                  isFilterBadgeCellValue(rawValue) ||
                  isFilterBadgeCellValue(formattedForBadge);
                const countPart = option && option.hasCount ? ` (${option.columnIndependentCount}/${option.totalCount})` : '';
                  
                return (
                  <div
                    key={index}
                    className={cn(
                      'flex w-full min-w-0 max-w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-xs',
                      showEntityBadge
                        ? 'border border-border/60 bg-background/60'
                        : 'bg-tertiary/50 border border-tertiary/20 text-background'
                    )}
                  >
                    {/* min-w-0 + overflow-hidden so flex child can shrink below content; ellipsis on inner text/pill */}
                    <div className="min-w-0 flex-1 overflow-hidden text-left">
                      {renderFilterOptionDisplay(rawValue, formatDisplayValue)}
                    </div>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {countPart ? (
                        <span
                          className={cn(
                            'tabular-nums',
                            showEntityBadge ? 'text-muted-foreground' : 'text-background/90'
                          )}
                        >
                          {countPart.trimStart()}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className={cn(
                          'shrink-0 rounded-full p-0.5 hover:bg-foreground/10',
                          !showEntityBadge && 'hover:bg-background/20'
                        )}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveFilter(filter);
                        }}
                      >
                        <X size={12}/>
                      </button>
                    </span>
                  </div>
                );
              })
            ) : (
              // Handle DateRangeFilter objects
              activeFilters && typeof activeFilters === 'object' && 'start' in activeFilters && (
                <span className="inline-flex items-center bg-tertiary/50 border border-tertiary/30 text-foreground rounded px-1 py-0.5 mr-1 mb-1">
                  Date Range Filter
                  <button 
                    className="ml-1 hover:bg-tertiary/30 rounded-full cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClearFilters();
                    }}
                  >
                    <X size={12} />
                  </button>
                </span>
              )
            )}
          </div>
        </div>
      )}
      
      {/* Range filter content (date range, number range, etc.) */}
      {rangeFilterContent && (
        <div className="border-b border-border dark:border-border/50">
          {rangeFilterContent}
        </div>
      )}
      
      {/* Search input */}
      <div className="p-3 border-b border-border dark:border-border/50">
        <input
          ref={searchInputRef}
          type="text"
          placeholder="Search..."
          className="w-full p-2 bg-transparent text-foreground border-b border-border dark:border-border/50 text-sm focus:outline-none focus:border-b-tertiary dark:focus:border-b-tertiary/50 transition-colors duration-200 placeholder:text-muted-foreground"
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      {/* Main content: list scrolls above footer (flex + measured list height) */}
      <div className="flex min-h-0 max-h-[min(80vh,520px)] flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-hidden flex flex-col">
          {!isOptionsLoaded ? (
            <div className="p-4 text-center text-muted-foreground text-xs">Loading options...</div>
          ) : filteredOptions.length > 0 ? (
            <div className="flex min-h-0 w-full flex-1 flex-col p-2">
              <div
                ref={listContainerRef}
                className="min-h-0 w-full flex-1 overflow-hidden"
              >
                <List
                  height={listHeight}
                  itemCount={filteredOptions.length}
                  itemSize={35}
                  width="100%"
                >
                  {({ index, style }) => {
                    const option = filteredOptions[index];
                    const isSelected = pendingSelections.includes(option.value);

                    // In independent facet mode, disable if 0 per user request
                    const isSelectable = option.columnIndependentCount > 0 || isSelected;
                    const shouldGreyOut = option.columnIndependentCount === 0 && !isSelected;

                    const labelForSearch = getFilterOptionLabel(option.rawValue, formatDisplayValue);

                    return (
                      <div
                        style={style}
                        className={`flex min-w-0 w-full max-w-full items-center py-1 px-2 rounded-l-md group ${
                          isSelected ? 'bg-gradient-to-r from-tertiary/20 to-transparent' : ''
                        } ${
                          isSelectable ? 'hover:bg-gradient-to-r from-tertiary/10 to-transparent cursor-pointer' : 'cursor-not-allowed opacity-50'
                        }`}
                        onClick={() => isSelectable ? onToggleOption(option.value) : null}
                      >
                        <div className={`w-4 h-4 border rounded mr-3 flex-shrink-0 flex items-center justify-center ${
                          isSelected ? 'bg-tertiary/80 dark:bg-tertiary/20 border-tertiary/30 dark:border-tertiary' : shouldGreyOut ? 'border-muted-foreground/30 bg-muted' : 'border-foreground/40 group-hover:border-tertiary/60 transition-colors duration-200'
                        }`}>
                          {isSelected && <Check size={12} className="text-tertiary-foreground" />}
                        </div>
                        <div
                          className={cn(
                            'min-w-0 flex-1 overflow-hidden text-left text-xs',
                            shouldGreyOut
                              ? 'text-muted-foreground'
                              : isSelected
                                ? 'font-medium text-tertiary'
                                : 'text-foreground'
                          )}
                          title={labelForSearch}
                        >
                          {renderFilterOptionDisplay(option.rawValue, formatDisplayValue)}
                        </div>

                        {/* Badge showing count */}
                        {showBadgesDropdown && (
                          <div className="ml-2 shrink-0">
                            {/* Show available/total */}
                            <span className={`text-xs px-3 py-1 rounded-full ${
                              isSelected
                                ? 'bg-tertiary text-tertiary-foreground' :
                              shouldGreyOut
                                ? 'bg-muted text-muted-foreground' :
                                'bg-green-500/10 text-green-500 border border-green-500/20'
                            }`}>
                              {option.columnIndependentCount}/{option.totalCount}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  }}
                </List>
              </div>
            </div>
          ) : (
            <div className="p-4 text-center text-muted-foreground text-xs">No results found</div>
          )}
        </div>

        {/* Apply/Clear buttons */}
        <div className="shrink-0 p-3 border-t border-border dark:border-border/50 bg-background flex justify-between items-center">
          <button
            onClick={() => onClearFilters(true)}
            className="cursor-pointer text-sm text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-background"
          >
            Clear
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onCancel}
              className="cursor-pointer text-sm px-3 py-1 text-foreground rounded hover:bg-background"
            >
              Cancel
            </button>
            {!autoApplyDropdown && (
              <button
                onClick={onApplyFilters}
                className="cursor-pointer text-sm px-3 py-1 bg-primary text-primary-foreground rounded hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={pendingSelections.length === 0 && !isFilterActive}
              >
                Apply
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

