/**
 * VirtualizedTable Component
 * 
 * Purpose: High-performance virtualized table with sorting, filtering, and pagination
 * Used in: app/virtualized-table/page.tsx
 * Why: Provides efficient rendering of large datasets with full functionality
 * 
 * Steps:
 * 1. Import hooks and utilities for separated concerns
 * 2. Initialize state using custom hooks
 * 3. Handle data processing through hooks
 * 4. Render table with rowRenderer logic
 */

"use client";

import React, { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { VariableSizeList, FixedSizeList } from "react-window";
import VirtualizedTableHeader from "../../components/filtering-table-header";
import VirtualizedTablePagination from "./components/table-pagination-buttons";
import VirtualizedTablePaginationNumbers from "./components/table-pagination-buttons-2";
import { ItemsPerPageSelector } from "./components/items-per-page-selector";
import { VirtualizedTableRow } from "./components/rows/table-row";
import { LoadingSpinner } from "../wrapper-specific/components/loading-spinner";
import { LoadingRows } from "./components/rows/rows-loading-state";
import { TableRowMeasurer } from "./components/TableRowMeasurer";
import { useRowExpansion } from "./components/row-expand/useRowExpansion";
import { TableColumn, TableConfig, FilterConfig, FilterUniqueValuesMap } from "../../types";
import { RowExpansionConfig } from "./components/row-expand/types";

////////////////////////////////////
// Type Definitions: Component props and interfaces
////////////////////////////////////

/**
 * Props for the VirtualizedTableComponent
 * Some props come directly from parent, others are destructured from tableConfig and filterConfig
 */
interface VirtualizedTableComponentProps<T = any> {
  // ============================================
  // Data & Display Props
  // ============================================
  data: T[];
  columns: TableColumn<T>[];
  visibleColumns: TableColumn<T>[];
  sortedData: T[];
  filteredData: T[];
  
  // ============================================
  // Refs
  // ============================================
  listRef: React.RefObject<FixedSizeList | VariableSizeList | null>;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  
  // ============================================
  // Event Handlers
  // ============================================
  onRowClick?: (row: T) => void;
  onActionClick?: (action: string, row: T) => void;
  onCellValueChange?: (rowIndex: number, columnKey: string, newValue: any) => void;
  actionConfigs?: (row: T) => any[];
  
  // ============================================
  // Sorting & Filtering Props
  // ============================================
  sortConfig: { key: string; direction: "ascending" | "descending" | "none" } | null;
  handleSort: (columnKey: string) => void;
  filters: Record<string, any>;
  handleFilterChange: (columnKey: string, values: any) => void;
  getFilteredDataExcludingColumn: (columnKey: string) => T[];
  effectiveSearchText: string;
  
  // ============================================
  // Pagination Props
  // ============================================
  usePagination: boolean;
  currentPage: number;
  handlePageChange: (page: number) => void;
  togglePaginationMode: () => void;
  /** When set, pagination uses this as total (API/server pagination). displayData is not sliced. */
  totalItemCount?: number;
  /** When set with totalItemCount, use this as items per page for total pages and "Showing X–Y of Z" (server pagination). */
  itemsPerPageOverride?: number;
  
  // ============================================
  // Accordion & Grouping Props
  // ============================================
  accordionConfig?: {
    groups: Array<{
      id: string;
      name: string;
      color: string;
      textColor: string;
    }>;
  };
  handleGroupToggle: (groupId: string) => void;
  openGroups: Set<string>;
  
  // ============================================
  // Selection & State Props
  // ============================================
  selectedItemId?: string | number;
  isItemLoading?: boolean;
  
  // ============================================
  // Configuration Objects
  // ============================================
  tableConfig?: TableConfig<T>;
  filterConfig?: FilterConfig<T>;
  filterUniqueValues?: FilterUniqueValuesMap;
  onFilterApply?: (key: string, items: string[], type: string, columnConfig?: { filterApiParams?: { text?: string; number?: { from: string; to: string }; date?: { start: string; end: string }; isArray?: boolean; valueField?: 'id' | 'item' } }) => void;
};
////////////////////////////////////
// Component Implementation: Main table logic
////////////////////////////////////

/**
 * High-performance virtualized table component
 * Supports sorting, filtering, pagination, and virtualization
 * 
 * @template T - The type of data items in the table
 * @param {VirtualizedTableComponentProps<T>} props - Component props
 * @returns {JSX.Element} Complete table component
 */
export function VirtualizedTableComponent<T = any>({
  // Data & Display Props
  data,
  columns,
  visibleColumns,
  sortedData,
  filteredData,
  
  // Refs
  listRef,
  scrollContainerRef,
  
  // Event Handlers
  onRowClick,
  onActionClick,
  onCellValueChange,
  actionConfigs,
  
  // Sorting & Filtering Props
  sortConfig,
  handleSort,
  filters,
  handleFilterChange,
  getFilteredDataExcludingColumn,
  effectiveSearchText,
  
  // Pagination Props
  usePagination,
  currentPage,
  handlePageChange,
  togglePaginationMode,
  totalItemCount,
  itemsPerPageOverride,
  
  // Accordion & Grouping Props
  accordionConfig,
  handleGroupToggle,
  openGroups,
  
  // Selection & State Props
  selectedItemId,
  isItemLoading,
  
  // Configuration Objects
  tableConfig,
  filterConfig,
  filterUniqueValues,
  onFilterApply,
}: VirtualizedTableComponentProps<T>) {
  // Extract props from tableConfig
  const {
    rowHeight = 40,
    minRowHeight = 40,
    tableHeight,
    dynamicRowHeight = true,
    emptyMessage = "No data available",
    loading,
    loadingStateShimmer = false,
    rowExpansion,
    actionMode = 'inline',
    editableColumns,
    groupStylerConfig,
    rowStyler,
  } = tableConfig || {};

  // Extract props from filterConfig
  const {
    itemsPerPage = 20,
    itemsPerPageOptions,
    onItemsPerPageChange,
    searchHighlightStyle = "bg-yellow-200 font-medium px-0 rounded text-inherit",
    autoApplyDropdown,
    showBadgesDropdown,
    rangeOpen,
    hidePaginationSwitch = false,
  } = filterConfig || {};

  const showItemsPerPageSelector =
    usePagination &&
    Boolean(itemsPerPageOptions?.length) &&
    typeof onItemsPerPageChange === "function";
  ////////////////////////////////////
  // Refs: Virtualized list reference for scroll control
  ////////////////////////////////////
  
  // Reference to the virtualized list for scroll control - REMOVED


  ////////////////////////////////////
  // Row Height State: Track calculated row height
  ////////////////////////////////////
  
  // State to store the calculated row height from measurement
  const [calculatedRowHeight, setCalculatedRowHeight] = useState(rowHeight);

  ////////////////////////////////////
  // Row Expansion: Manage expandable row state
  ////////////////////////////////////
  
  // Initialize row expansion hook if config is provided
  const rowExpansionEnabled = rowExpansion?.enabled !== false && !!rowExpansion;
  const {
    isRowExpanded,
    toggleRow,
    getChildren,
    isLoadingChildren,
    setListRef,
    resetAfterIndex
  } = useRowExpansion<T>(rowExpansionEnabled ? rowExpansion : undefined);







  ////////////////////////////////////
  // Pagination Hook: Manage pagination state and logic - REMOVED
  ////////////////////////////////////

  ////////////////////////////////////
  // Internal Search State: Manage global search results - REMOVED
  ////////////////////////////////////

  
  ////////////////////////////////////
  // Filtering Hook: Manage filtering state and logic - REMOVED
  ////////////////////////////////////

  // Initialize accordion column management - REMOVED
  
  ////////////////////////////////////
  // Sorting Hook: Manage sorting state and logic - REMOVED
  ////////////////////////////////////

  ////////////////////////////////////
  // Search Effect: Run global search when search text changes - REMOVED
  ////////////////////////////////////
  

  ////////////////////////////////////
  // Data Processing: Calculate display data based on pagination
  ////////////////////////////////////
  
  /**
   * Get data to display based on pagination settings.
   * When totalItemCount is set (API pagination), data is already the current page — no slice.
   * Otherwise returns current page slice of sortedData.
   */
  const displayData = useMemo(() => {
    if (!usePagination) return sortedData;
    if (totalItemCount != null) return sortedData; // API pagination: data is already one page
    const totalItems = sortedData.length;
    const totalPages = Math.ceil(totalItems / itemsPerPage);
    const actualPage = (currentPage > totalPages && totalPages > 0) ? 1 : currentPage;
    const startIndex = (actualPage - 1) * itemsPerPage;
    return sortedData.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedData, usePagination, currentPage, itemsPerPage, totalItemCount]);

  const effectiveTotal = totalItemCount ?? sortedData.length;
  const effectiveItemsPerPage = (totalItemCount != null && itemsPerPageOverride != null) ? itemsPerPageOverride : itemsPerPage;
  const effectiveTotalPages = Math.ceil(effectiveTotal / effectiveItemsPerPage);

  ////////////////////////////////////
  // Row Height Calculation: Calculate height based on content
  ////////////////////////////////////
  
  /**
   * Calculate row height using measured height from TableRowMeasurer
   * Accounts for expanded content if row expansion is enabled
   */
  const calculateRowHeight = useCallback((index: number): number => {
    const baseHeight = calculatedRowHeight;
    
    // If row expansion is enabled, check if this row is expanded
    if (rowExpansionEnabled && displayData[index]) {
      const item = displayData[index];
      const rowId = (item as any)?.id;
      
      if (rowId && isRowExpanded(rowId)) {
        // Row is expanded, calculate height based on children count
        // Precise calculation: only row content, no padding
        const children = getChildren(rowId);
        const childrenCount = children.length;
        
        if (childrenCount === 0) {
          // Empty state: just the text line height (~20px)
          return baseHeight + 20;
        }
        
        // Per child row: title line (~20px) + subtitle line (~16px) + mt-1 (4px) = ~40px
        const heightPerChild = 40;
        
        // Calculate total expanded height (no padding, no spacing)
        const expandedHeight = childrenCount * heightPerChild;
        
        return baseHeight + expandedHeight;
      }
    }
    
    // Default: return base height
    return baseHeight;
  }, [calculatedRowHeight, rowExpansionEnabled, rowExpansion, displayData, isRowExpanded, getChildren]);


  ////////////////////////////////////
  // Dynamic Height Calculation: Calculate height based on visible rows
  ////////////////////////////////////
  
  /**
   * Calculate table height based on the number of visible rows
   * Uses either fixed height or calculates based on row count
   * For variable list: sums individual row heights (including expanded children) up to itemsPerPage
   */
  const bodyHeight = useMemo(() => {
    // If fixed height is provided, use it
    if (tableHeight && tableHeight > 0) {
      return tableHeight;
    }
    
    // Calculate height based on visible rows
    // For variable list: sum individual row heights (including expanded children) up to itemsPerPage
    const rowCount = Math.min(displayData.length, effectiveItemsPerPage);
    const baseRowHeight = rowHeight || calculatedRowHeight || 40;
    
    let calculatedHeight: number;
    
    if (rowExpansionEnabled && dynamicRowHeight) {
      // Sum up all individual row heights (including expanded children)
      calculatedHeight = 0;
      for (let i = 0; i < rowCount; i++) {
        calculatedHeight += calculateRowHeight(i);
      }
    } else {
      // Simple calculation: row count * row height
      calculatedHeight = rowCount * baseRowHeight;
    }
    
    // Ensure minimum height (but don't cap maximum - let it grow as needed)
    const minHeight = 200;
    
    return Math.max(minHeight, calculatedHeight);
  }, [tableHeight, displayData.length, rowHeight, calculatedRowHeight, effectiveItemsPerPage, rowExpansionEnabled, dynamicRowHeight, calculateRowHeight]);



  ////////////////////////////////////
  // Row Renderer: Render individual table rows
  ////////////////////////////////////
  
  /**
   * Render individual table rows with proper formatting
   * Handles cell value formatting and row click events
   */
  const rowRenderer = useCallback(({ index, style }: { index: number; style: React.CSSProperties }) => {
    const item = displayData[index];
    const isSelected = selectedItemId && (item as any).id && (item as any).id.toString() === selectedItemId.toString();
    const rowId = (item as any)?.id;
    
    // Create toggle handler that resets list after index
    const handleToggleRow = rowId ? async () => {
      await toggleRow(rowId, item);
      // Use setTimeout to ensure state updates are applied before resetting heights
      setTimeout(() => {
        resetAfterIndex(index);
      }, 0);
    } : undefined;
    
    return (
      <VirtualizedTableRow
        item={item}
        columns={visibleColumns}
        onRowClick={onRowClick}
        style={style}
        isLastRow={index === displayData.length - 1}
        onActionClick={onActionClick}
        actionMode={actionMode}
        actionClickConfigs={actionConfigs?.(item)}
        globalSearchText={effectiveSearchText}
        truncateText={!dynamicRowHeight}
        isSelected={!!isSelected}
        editableColumns={editableColumns}
        onCellValueChange={onCellValueChange}
        rowIndex={index}
        calculatedRowHeight={calculatedRowHeight}
        groupStylerConfig={groupStylerConfig}
        rowStyler={rowStyler}
        searchHighlightStyle={searchHighlightStyle}
        // Row expansion props
        rowExpansionEnabled={rowExpansionEnabled}
        isRowExpanded={rowId ? isRowExpanded(rowId) : false}
        onToggleRow={handleToggleRow}
        expandedChildren={rowId && rowExpansionEnabled ? getChildren(rowId) : []}
        isLoadingChildren={rowId && rowExpansionEnabled ? isLoadingChildren(rowId) : false}
        renderExpandedContent={rowExpansion?.renderExpandedContent}
        expandedContentHeight={rowExpansion?.expandedContentHeight}
      />
    );
  }, [displayData, visibleColumns, onRowClick, onActionClick, actionMode, actionConfigs, dynamicRowHeight, effectiveSearchText, selectedItemId, editableColumns, onCellValueChange, groupStylerConfig, rowStyler, searchHighlightStyle, rowExpansionEnabled, isRowExpanded, toggleRow, getChildren, isLoadingChildren, rowExpansion, resetAfterIndex]);

  ////////////////////////////////////
  // Scroll Container Ref- REMOVED
  ////////////////////////////////////


  return (
    <div className="flex flex-col h-full gap-0 p-0 relative">
      {/* Hidden measurement component for accurate row height calculation (only when dynamic height is enabled) */}
      {dynamicRowHeight && displayData.length > 0 && (
        <TableRowMeasurer
          data={displayData}
          columns={columns}
          onHeightCalculated={setCalculatedRowHeight}
          onRowClick={onRowClick}
          onActionClick={onActionClick}
          actionMode={actionMode}
          actionConfigs={actionConfigs}
          globalSearchText={effectiveSearchText}
          minRowHeight={minRowHeight}
        />
      )}
      
      {/* TABLE HEADER AND ROWS LIST CONTAINER
      contain the table header and the table rows list in a flex-col
      this allows the table header to be away from the scroll container, being visible all the time.
      */}
      
      <div className="flex flex-col flex-1 w-full overflow-auto">
        <div className={`sticky top-0 z-10 w-full ${accordionConfig?.groups && accordionConfig?.groups?.length > 0 ? 'pt-[40px]' : ''}`}>
          {/* Table header with sorting and filtering */}
          <VirtualizedTableHeader
            columns={visibleColumns}
            sortConfig={sortConfig || { key: "", direction: "none" }}
            handleSort={handleSort}
            activeFilters={filters}
            handleFilterChange={handleFilterChange}
            data={data}
            filteredData={filteredData}
            getFilteredDataExcludingColumn={getFilteredDataExcludingColumn}
            autoApplyDropdown={autoApplyDropdown}
            showBadgesDropdown={showBadgesDropdown}
            rangeOpen={rangeOpen}
            accordionConfig={accordionConfig}
            handleGroupToggle={handleGroupToggle}
            openGroups={openGroups}
            filterUniqueValues={filterUniqueValues}
            onFilterApply={onFilterApply}
          />
        </div>

        {/* #3 Table container - takes remaining space, and the absolute will overflow the component
        will leave overflow here as this div has width not allowing sticky to work till the end. better UX */}
        <div className="relative flex-1 w-full" ref={scrollContainerRef}>
          <div className={` top-0 left-0 h-full min-w-full  border-gray-200`}>
          {/* Table container with proper flex layout */}
            <div className={`h-full flex flex-col flex-1 min-h-0 rounded
              ${!isItemLoading ? '' : 'opacity-20 pointer-events-none'}`}>


              
              {/* Table body with virtualization - this is the key container */}
              <div className="flex-1 min-h-0 overflow">
                {loading ? (
                  loadingStateShimmer ? (
                    <LoadingRows
                      columns={columns}
                      rowHeight={rowHeight}
                      containerHeight={bodyHeight}
                      showActions={!!onActionClick}
                      actionMode={actionMode}
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full">
                      <LoadingSpinner />
                    </div>
                  )
                ) : displayData.length === 0 ? (
                  <div className="flex items-center justify-center h-full">
                    <div className="text-center text-gray-500">
                      <p className="text-lg font-medium mb-2">No data found</p>
                      <p className="text-sm">Try adjusting your filters or search terms</p>
                    </div>
                  </div>
                ) : displayData.length > 0 ? (
                  <div className="h-full relative">
                    {dynamicRowHeight ? (
                      <VariableSizeList
                        key={`table-${calculatedRowHeight}`} // Force re-render when height changes
                        ref={(ref: any) => {
                          listRef.current = ref;
                          if (rowExpansionEnabled) {
                            setListRef(ref);
                          }
                        }}
                        height={bodyHeight}
                        width="100%"
                        itemCount={displayData.length}
                        itemSize={calculateRowHeight}
                        style={{
                          overflow: 'visible' // for sticky columns
                        }}
                      >
                        {rowRenderer}
                      </VariableSizeList>
                    ) : (
                      <FixedSizeList
                        ref={listRef as React.RefObject<FixedSizeList>}
                        height={rowHeight * displayData.length}
                        width="100%"
                        itemCount={displayData.length}
                        itemSize={rowHeight}
                        style={{
                          overflow: 'visible' // for sticky columns
                        }}
                      >
                        {rowRenderer}
                      </FixedSizeList>
                    )}
                  </div>
                ) : (
                  <div className="px-4 py-8 text-center text-gray-500">
                    {emptyMessage}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      
      
      {/* Pagination controls (only shown when pagination is enabled) */}
      {usePagination && (
        <div className="flex flex-col gap-2">
          <VirtualizedTablePaginationNumbers
            currentPage={currentPage}
            totalPages={effectiveTotalPages}
            onPageChange={handlePageChange}
          />
        </div>
      )}
      
      {/* Table footer: stats, optional items-per-page, pagination toggle */}
      <div className={`flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-4 py-2 ${!usePagination ? 'bg-gray-50 border-t border-gray-200' : ''}`}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4 min-w-0 w-full justify-between">
          {!usePagination && (
            <div className="text-sm text-gray-500">
              Showing {displayData.length} of {effectiveTotal} items
            </div>
          )}
          {usePagination && (
            <div className="text-sm text-gray-500">
              {effectiveTotal === 0
                ? '0 items'
                : `Showing ${(currentPage - 1) * effectiveItemsPerPage + 1}-${Math.min(currentPage * effectiveItemsPerPage, effectiveTotal)} of ${effectiveTotal} items`}
            </div>
          )}
          {showItemsPerPageSelector && onItemsPerPageChange && itemsPerPageOptions && (
            <ItemsPerPageSelector
              value={itemsPerPage}
              options={itemsPerPageOptions}
              onChange={onItemsPerPageChange}
              disabled={!!loading}
            />
          )}
        </div>
        {!hidePaginationSwitch && (
        <div className="flex items-center sm:ml-auto">
          <label className="flex items-center text-sm text-gray-600 mr-2">
            <input
              type="checkbox"
              checked={usePagination}
              onChange={togglePaginationMode}
              className="mr-1"
            />
              Use pagination
            </label>
          </div>
        )}
      </div>
    </div>

  );
} 