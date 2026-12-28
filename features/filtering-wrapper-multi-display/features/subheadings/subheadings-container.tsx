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

import React, { useState, useRef, useCallback, useMemo, useEffect, Fragment } from "react";
import { VariableSizeList, FixedSizeList } from "react-window";
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  type DragEndEvent,
  type CollisionDetection,
} from "@dnd-kit/core";
import VirtualizedTableHeader from "../../components/filtering-table-header";
import VirtualizedTablePagination from "./components/table-pagination-buttons";
import VirtualizedTablePaginationNumbers from "./components/table-pagination-buttons-2";
import { VirtualizedTableRow } from "./components/rows/table-row";
import { LoadingSpinner } from "../wrapper-specific/components/loading-spinner";
import { LoadingRows } from "./components/rows/rows-loading-state";
import { LoadingRowsListView } from "./components/rows/rows-loading-state-list";
import { TableRowMeasurer } from "./components/TableRowMeasurer";
import { useRowExpansion } from "./components/row-expand/useRowExpansion";
import { TableColumn, TableConfig, FilterConfig, FilterUniqueValuesMap } from "../../types";
import { RowExpansionConfig } from "./components/row-expand/types";
import { ChevronDown } from "lucide-react";
import { capitalizeAllFirstLetters } from "@/lib/utils";
import { calculateGroupSums } from "./utils/calculate-group-sums";
import { GroupSummaryRow } from "./components/rows/group-summary-row";
// DnD imports
import type { SubheadingsUpdateContext } from "./dnd";
import {
  useSubHeadingsDnd,
  processGroupChange,
  useSubheadingsReducerState,
  DraggableRow,
  DroppableGroup,
  DroppableRowCell,
  createCellId,
  SUBHEADINGS_DROP_PLACEHOLDER_HEIGHT,
} from "./dnd";

////////////////////////////////////
// Type Definitions: Component props and interfaces
////////////////////////////////////

/**
 * Props for the VirtualizedTableComponent
 * Some props come directly from parent, others are destructured from tableConfig and filterConfig
 */
interface SubHeadingsContainerProps<T = any> {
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
  /** Server-provided facet values per column, so pickers list every value not just this page. */
  filterUniqueValues?: FilterUniqueValuesMap;
  /** Turns a column-header filter selection into a server request. Without it, filters are local only. */
  onFilterApply?: (
    key: string,
    items: string[],
    type: string,
    columnConfig?: {
      filterApiParams?: {
        text?: string;
        number?: { from: string; to: string };
        date?: { start: string; end: string };
        isArray?: boolean;
        valueField?: 'id' | 'item';
      };
    },
  ) => void;
  
  // ============================================
  // Grouping Props
  // ============================================
  groupByKey?: string; // Key to group by (defaults to 'status')
  groupsConfig?: Array<{ key: string; label: string }>; // Explicit group configuration (shows all groups even if empty)
  /**
   * Flat list mode: hide per-group collapsible headers (chevron + label + count).
   * Use with a single synthetic bucket (constant `groupByKey` on every row) and `manualSorting` for reorder-only UIs.
   */
  listView?: boolean;

  // ============================================
  // Drag and Drop Props
  // ============================================
  subheadingsDragEnd?: (updatedData: T[]) => void; // Legacy: group-level drop updates flat data
  /** When true, per-row cells + reducer ordering; use with `onSubheadingsItemUpdate` for API sync. */
  manualSorting?: boolean;
  idKey?: string;
  onSubheadingsItemUpdate?: (ctx: SubheadingsUpdateContext<T>) => void | Promise<void>;
  loadingItemIds?: string[];
  isManualOnChangeRef?: React.MutableRefObject<boolean>;
};
////////////////////////////////////
// Component Implementation: Main table logic
////////////////////////////////////

/**
 * High-performance virtualized table component
 * Supports sorting, filtering, pagination, and virtualization
 * 
 * @template T - The type of data items in the table
 * @param {SubHeadingsContainerProps<T>} props - Component props
 * @returns {JSX.Element} Complete table component
 */
export function SubHeadingsContainer<T = any>({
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

  // Grouping Props
  groupByKey = 'status',
  groupsConfig,
  listView = false,

  // Drag and Drop Props
  subheadingsDragEnd,
  manualSorting = false,
  idKey = "id",
  onSubheadingsItemUpdate,
  loadingItemIds,
  isManualOnChangeRef,
}: SubHeadingsContainerProps<T>) {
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
    searchHighlightStyle = "bg-yellow-200 font-medium px-0 rounded text-inherit",
    autoApplyDropdown,
    showBadgesDropdown,
    rangeOpen,
    hidePaginationSwitch = false,
  } = filterConfig || {};
  ////////////////////////////////////
  // Refs: SubHeadings list reference for scroll control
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
   * Get data to display based on pagination settings
   * Returns all data if pagination is disabled, or current page slice if enabled
   */
  const displayData = useMemo(() => {
    if (!usePagination) return sortedData;
    
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedData.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedData, usePagination, currentPage, itemsPerPage]);

  ////////////////////////////////////
  // Grouping: Group data by the specified key
  ////////////////////////////////////
  
  /**
   * Group filtered data by the groupByKey
   * Returns a map of group values to arrays of items
   * If groupsConfig is provided, always includes all groups (even empty ones)
   */
  const derivedGroupedData = useMemo(() => {
    const groups: Record<string, T[]> = {};

    if (groupsConfig && groupsConfig.length > 0) {
      groupsConfig.forEach((group) => {
        groups[group.key] = [];
      });
    }

    filteredData.forEach((item) => {
      const groupValue = (item as any)[groupByKey];
      const key =
        groupValue !== null && groupValue !== undefined
          ? String(groupValue)
          : "Unknown";

      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(item);
    });

    if (manualSorting) {
      Object.keys(groups).forEach((k) => {
        groups[k] = [...groups[k]].sort(
          (a, b) =>
            ((a as Record<string, number>).manual_sorting ?? 0) -
            ((b as Record<string, number>).manual_sorting ?? 0)
        );
      });
    }

    return groups;
  }, [filteredData, groupByKey, groupsConfig, manualSorting]);

  const { state: boardState, dispatch } = useSubheadingsReducerState<T>(
    derivedGroupedData,
    groupByKey,
    isManualOnChangeRef,
    onSubheadingsItemUpdate,
    idKey
  );

  const groupedData = manualSorting
    ? boardState.groupedData
    : derivedGroupedData;

  /** Synced from collision detection — real pointer Y for row half / insert index (not activator+delta). */
  const subheadingsPointerRef = useRef<{ x: number; y: number } | null>(null);

  const subheadingsCollisionDetection = useMemo<CollisionDetection>(() => {
    return (args) => {
      if (args.pointerCoordinates != null) {
        subheadingsPointerRef.current = args.pointerCoordinates;
      }
      return pointerWithin(args);
    };
  }, []);

  const {
    sensors,
    dragState,
    handleDragStart,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
  } = useSubHeadingsDnd({
    manualSorting,
    dispatch,
    groupedData: manualSorting ? boardState.groupedData : undefined,
    idKey,
    boardState: manualSorting ? boardState : undefined,
    pointerCoordinatesRef: manualSorting ? subheadingsPointerRef : undefined,
  });

  const draggedItem = useMemo(() => {
    if (!dragState.activeId) return null;
    if (manualSorting) {
      for (const k of Object.keys(groupedData)) {
        const found = groupedData[k].find((item) => {
          const row = item as Record<string, unknown>;
          return String(row[idKey] ?? "") === dragState.activeId;
        });
        if (found) return found;
      }
      return null;
    }
    return (
      filteredData.find((item) => {
        const row = item as Record<string, unknown>;
        const rid = row.id ?? row._id;
        return String(rid) === dragState.activeId;
      }) || null
    );
  }, [dragState.activeId, filteredData, groupedData, idKey, manualSorting]);

  /**
   * Get group keys - use config if provided, otherwise use data-driven keys
   */
  const groupKeys = useMemo(() => {
    if (groupsConfig && groupsConfig.length > 0) {
      // Use configured groups in order, ensuring all groups are shown
      return groupsConfig.map(group => group.key);
    }
    // Fallback to data-driven groups (original behavior)
    return Object.keys(groupedData).sort();
  }, [groupedData, groupsConfig]);

  /**
   * Format group display name
   * Uses label from groupsConfig if available, otherwise formats the key
   */
  const formatGroupName = (key: string): string => {
    // If groupsConfig is provided, use the label from config
    if (groupsConfig) {
      const groupConfig = groupsConfig.find(g => g.key === key);
      if (groupConfig) {
        return groupConfig.label;
      }
    }
    
    // Fallback to original formatting logic
    if (groupByKey === 'status') {
      return capitalizeAllFirstLetters(key);
    }
    // Default: capitalize and replace underscores
    return key
      .replace(/_/g, ' ')
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  };

  // State for tracking which groups are expanded
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(groupKeys));

  // Initialize all groups as expanded when groupKeys change
  useEffect(() => {
    setExpandedGroups(new Set(groupKeys));
  }, [groupKeys.length, groupKeys.join(',')]); // Update when groupKeys change

  const toggleGroup = (groupKey: string) => {
    if (listView) return;
    setExpandedGroups(prev => {
      const newSet = new Set(prev);
      if (newSet.has(groupKey)) {
        newSet.delete(groupKey);
      } else {
        newSet.add(groupKey);
      }
      return newSet;
    });
  };

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    if (!listView) return;
    if (groupKeys.length > 1) {
      console.warn(
        '[SubHeadingsContainer] listView is intended for a single group; found',
        groupKeys.length,
        'groups.'
      );
    }
  }, [listView, groupKeys.length, groupKeys.join(',')]);

  ////////////////////////////////////
  // Drag and Drop: Handle drag end event
  ////////////////////////////////////
  
  /**
   * Handle drag end event
   * Updates the item's groupByKey field and calls the callback
   */
  const onDragEnd = (event: DragEndEvent) => {
    if (manualSorting) {
      handleDragEnd(event);
      return;
    }

    if (!subheadingsDragEnd) {
      return;
    }

    const result = handleDragEnd(event);

    if (!result) {
      return;
    }

    const { itemId, targetGroupKey, dragSource } = result;

    if (dragSource?.groupKey === targetGroupKey) {
      return;
    }

    const updatedData = processGroupChange(
      data as Record<string, unknown>[],
      itemId,
      targetGroupKey,
      groupByKey
    ) as T[];

    subheadingsDragEnd(updatedData);
  };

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
    const rowCount = Math.min(displayData.length, itemsPerPage);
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
  }, [tableHeight, displayData.length, rowHeight, calculatedRowHeight, itemsPerPage, rowExpansionEnabled, dynamicRowHeight, calculateRowHeight]);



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
    <DndContext
      sensors={sensors}
      collisionDetection={subheadingsCollisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={handleDragCancel}
    >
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
            // Without these two, a column-header filter in this view only ever updated
            // local state: `onFilterApply` is what turns a selection into a server
            // request, and `filterUniqueValues` is what lets the picker offer the full
            // set of values rather than just those on the current page.
            onFilterApply={onFilterApply}
            filterUniqueValues={filterUniqueValues}
          />
        </div>

        {/* #3 Table container - takes remaining space, and the absolute will overflow the component
        will leave overflow here as this div has width not allowing sticky to work till the end. better UX */}
        <div className="relative flex-1 w-full" ref={scrollContainerRef}>
          <div className={` top-0 left-0 h-full min-w-full  border-gray-200`}>
          {/* Table container with proper flex layout */}
            <div className={`h-full flex flex-col flex-1 min-h-0 rounded
              ${!isItemLoading ? '' : 'opacity-20 pointer-events-none'}`}>


              
              {/* Table body with grouped collapsible sections */}
              <div className="flex-1 min-h-0 w-full">
                {loading ? (
                  loadingStateShimmer ? (
                    listView ? (
                      <LoadingRowsListView
                        columns={columns}
                        rowHeight={rowHeight}
                        containerHeight={bodyHeight}
                        showActions={!!onActionClick}
                        actionMode={actionMode}
                      />
                    ) : (
                      <LoadingRows
                        columns={columns}
                        rowHeight={rowHeight}
                        containerHeight={bodyHeight}
                        showActions={!!onActionClick}
                        actionMode={actionMode}
                      />
                    )
                  ) : (
                    <div className="flex items-center justify-center h-full">
                      <LoadingSpinner />
                    </div>
                  )
                ) : groupKeys.length === 0 ? (
                  <div className="flex items-center justify-center h-full">
                    <div className="text-center text-gray-500">
                      <p className="text-lg font-medium mb-2">No data found</p>
                      <p className="text-sm">Try adjusting your filters or search terms</p>
                    </div>
                  </div>
                ) : (
                  <div className={`flex flex-col w-full ${listView ? 'gap-0' : 'gap-8'}`}>
                    {groupKeys.map((groupKey) => {
                      const groupItems = groupedData[groupKey];
                      const isExpanded = listView ? true : expandedGroups.has(groupKey);

                      const groupShell = (inner: React.ReactNode) =>
                        manualSorting ? (
                          <div key={groupKey} className="w-full">
                            {inner}
                          </div>
                        ) : (
                          <DroppableGroup
                            key={groupKey}
                            groupKey={groupKey}
                            isExpanded={isExpanded}
                          >
                            {inner}
                          </DroppableGroup>
                        );

                      return groupShell(
                        <div className="w-full">
                          {!listView && (
                          <div
                            className="w-[100%] flex items-center justify-between px-0 py-3 cursor-pointer hover:bg-tertiary/10 group transition-colors border-b border-tertiary/10"
                            onClick={() => toggleGroup(groupKey)}
                          >
                            <div className="flex items-center gap-2 sticky left-2">
                              <ChevronDown
                                className={`w-4 h-4 text-foreground/70 group-hover:text-tertiary transition-transform duration-300 ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                              />                                   
                              <span className="text-sm font-medium text-foreground group-hover:text-tertiary transition-transform duration-300">
                                {formatGroupName(groupKey)}
                              </span>
                              <span className="text-xs text-foreground/50 group-hover:text-tertiary transition-transform duration-300">
                                ({groupItems.length})
                              </span>
                            </div>
                          </div>
                          )}

                          {/* Collapsible Content (always expanded when listView) */}
                          <div
                            className={`grid transition-all duration-300 ease-in-out ${
                              isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                            }`}
                          >
                            <div className={`w-full ${!isExpanded ? 'overflow-hidden' : ''}`}>
                              <div className="w-full">
                                {(() => {
                                  const vp = boardState.virtualPlaceholder;
                                  const showDropPreview =
                                    manualSorting &&
                                    !!boardState.activeId &&
                                    vp?.groupKey === groupKey;
                                  const insertIdx = vp?.insertIndex ?? -1;

                                  const insertionStrip = (
                                    <div
                                      key="subheadings-insert-preview"
                                      className="w-full rounded-md border-2 border-dashed border-tertiary bg-tertiary/15 dark:bg-tertiary/25"
                                      style={{
                                        height: SUBHEADINGS_DROP_PLACEHOLDER_HEIGHT,
                                        minHeight: SUBHEADINGS_DROP_PLACEHOLDER_HEIGHT,
                                      }}
                                      aria-hidden
                                    />
                                  );

                                  if (manualSorting && groupItems.length === 0) {
                                    return (
                                      <DroppableRowCell
                                        key={`empty-${groupKey}`}
                                        cellId={createCellId(groupKey, 0)}
                                        groupKey={groupKey}
                                        rowIndex={0}
                                      >
                                        {showDropPreview && insertIdx === 0
                                          ? insertionStrip
                                          : null}
                                        <div
                                          className="min-h-10 w-full"
                                          aria-hidden
                                        />
                                      </DroppableRowCell>
                                    );
                                  }

                                  return (
                                    <>
                                      {groupItems.map((item, index) => {
                                        const isSelected =
                                          selectedItemId &&
                                          (item as any).id &&
                                          (item as any).id.toString() ===
                                            selectedItemId.toString();
                                        const rowId = (item as any)?.id;
                                        const itemId =
                                          (item as any)?.id ||
                                          (item as any)?._id ||
                                          index;
                                        const rowLoading =
                                          loadingItemIds?.includes(String(itemId)) ??
                                          false;

                                        const handleToggleRow = rowId
                                          ? async () => {
                                              await toggleRow(rowId, item);
                                              setTimeout(() => {
                                                resetAfterIndex(index);
                                              }, 0);
                                            }
                                          : undefined;

                                        const rowBody = (
                                          <DraggableRow
                                            item={item}
                                            itemId={itemId}
                                            groupKey={groupKey}
                                            rowIndex={index}
                                            isSummaryRow={false}
                                          >
                                            <VirtualizedTableRow
                                              item={item}
                                              columns={visibleColumns}
                                              onRowClick={onRowClick}
                                              style={{ width: "100%" }}
                                              isLastRow={
                                                index === groupItems.length - 1
                                              }
                                              onActionClick={onActionClick}
                                              actionMode={actionMode}
                                              actionClickConfigs={actionConfigs?.(
                                                item
                                              )}
                                              globalSearchText={effectiveSearchText}
                                              truncateText={!dynamicRowHeight}
                                              isSelected={!!isSelected}
                                              editableColumns={editableColumns}
                                              onCellValueChange={onCellValueChange}
                                              rowIndex={index}
                                              calculatedRowHeight={
                                                calculatedRowHeight
                                              }
                                              groupStylerConfig={groupStylerConfig}
                                              rowStyler={rowStyler}
                                              searchHighlightStyle={
                                                searchHighlightStyle
                                              }
                                              rowExpansionEnabled={
                                                rowExpansionEnabled
                                              }
                                              isRowExpanded={
                                                rowId
                                                  ? isRowExpanded(rowId)
                                                  : false
                                              }
                                              onToggleRow={handleToggleRow}
                                              expandedChildren={
                                                rowId && rowExpansionEnabled
                                                  ? getChildren(rowId)
                                                  : []
                                              }
                                              isLoadingChildren={
                                                rowId && rowExpansionEnabled
                                                  ? isLoadingChildren(rowId)
                                                  : false
                                              }
                                              renderExpandedContent={
                                                rowExpansion?.renderExpandedContent
                                              }
                                              expandedContentHeight={
                                                rowExpansion?.expandedContentHeight
                                              }
                                            />
                                          </DraggableRow>
                                        );

                                        if (!manualSorting) {
                                          return (
                                            <div
                                              key={itemId}
                                              className={
                                                rowLoading
                                                  ? "opacity-50 pointer-events-none"
                                                  : undefined
                                              }
                                            >
                                              {rowBody}
                                            </div>
                                          );
                                        }

                                        return (
                                          <Fragment key={itemId}>
                                            {showDropPreview &&
                                            insertIdx === index
                                              ? insertionStrip
                                              : null}
                                            <DroppableRowCell
                                              cellId={createCellId(
                                                groupKey,
                                                index
                                              )}
                                              groupKey={groupKey}
                                              rowIndex={index}
                                            >
                                              <div
                                                className={
                                                  rowLoading
                                                    ? "opacity-50 pointer-events-none"
                                                    : undefined
                                                }
                                              >
                                                {rowBody}
                                              </div>
                                            </DroppableRowCell>
                                          </Fragment>
                                        );
                                      })}
                                      {manualSorting &&
                                      groupItems.length > 0 ? (
                                        <>
                                          {showDropPreview &&
                                          insertIdx === groupItems.length
                                            ? insertionStrip
                                            : null}
                                          <DroppableRowCell
                                            cellId={createCellId(
                                              groupKey,
                                              groupItems.length
                                            )}
                                            groupKey={groupKey}
                                            rowIndex={groupItems.length}
                                          >
                                            <div
                                              className="min-h-1 w-full"
                                              aria-hidden
                                            />
                                          </DroppableRowCell>
                                        </>
                                      ) : null}
                                    </>
                                  );
                                })()}
                                
                                {/* Summary Row - Display sums for number field columns */}
                                {(() => {
                                  const sums = calculateGroupSums({
                                    items: groupItems,
                                    columns: visibleColumns
                                  });
                                  
                                  return (
                                    <GroupSummaryRow
                                      key={`summary-${groupKey}`}
                                      columns={visibleColumns}
                                      groupSums={sums}
                                    />
                                  );
                                })()}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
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
          {/* <VirtualizedTablePagination
            currentPage={currentPage}
            totalPages={Math.ceil(sortedData.length / itemsPerPage)}
            onPageChange={handlePageChange}
            totalItems={sortedData.length}
            itemsPerPage={itemsPerPage}
          /> */}
          <VirtualizedTablePaginationNumbers
            currentPage={currentPage}
            totalPages={Math.ceil(sortedData.length / itemsPerPage)}
            onPageChange={handlePageChange}
          />
        </div>
      )}
      
      </div>

      {/* Drag Overlay - Shows ghost row during drag */}
      <DragOverlay>
        {dragState.activeId && draggedItem ? (
          <div className="opacity-50 bg-tertiary/50 border-2 border-tertiary rounded">
            <VirtualizedTableRow
              item={draggedItem}
              columns={visibleColumns}
              style={{ width: '100%' }}
              isLastRow={false}
              globalSearchText={effectiveSearchText}
              truncateText={!dynamicRowHeight}
              calculatedRowHeight={calculatedRowHeight}
              groupStylerConfig={groupStylerConfig}
              rowStyler={rowStyler}
              searchHighlightStyle={searchHighlightStyle}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
} 