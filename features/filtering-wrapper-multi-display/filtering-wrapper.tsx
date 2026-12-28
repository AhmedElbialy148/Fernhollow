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

import React, { useState, useRef, useCallback, useMemo, useEffect, lazy, Suspense } from "react";
import { VariableSizeList, FixedSizeList } from "react-window";
import { usePathname } from "next/navigation";
import { LoadingSpinner } from "./features/wrapper-specific/components/loading-spinner";
import { TableColumn, TableConfig, FilterConfig, FilterUniqueValuesMap } from "./types";
import { useTableSorting, useTableFiltering, useTablePagination } from "./features/wrapper-specific/hooks";
import { HeaderFiltersWrapper } from "./features/wrapper-specific/components/header-filters-wrapper";
import { performGlobalSearch, DEFAULT_SEARCH_CONFIG } from "./utils/search/search-utils";
import { SearchableColumn } from "./types/search";
import { PillFilter } from "./components/PillFilter/pill-filters-wrapper";
import { DateFilterButton } from "./features/wrapper-specific/components/DateFilterSingle";
import { useAccordionColumns } from "./features/wrapper-specific/hooks/useAccordionColumns";
import { GroupIndicators } from "./features/wrapper-specific/components/GroupIndicators";
import { ZoneFilters } from "./features/wrapper-specific/components/ZoneFilters";
import { VirtualizedTableComponent } from "./features/virtualized-table/virtualized-table-container";
import ViewToggleButton from "./components/view-toggle-button";
import CalendarContainer from "./features/calendar/calendar-container";
import KanbanWrapper from "./features/kanban/kanban-wrapper";
import { SubHeadingsContainer } from "./features/subheadings/subheadings-container";
import { LucideIcon } from "lucide-react";
import type { ColumnConfig, KanbanUpdateContext } from "./features/kanban/types/kanban-types";
import type { SubheadingsUpdateContext } from "./features/subheadings/dnd";
import { Loading } from "@/components/ui/loading";

////////////////////////////////////
// Type Definitions: Component props and interfaces
////////////////////////////////////

/**
 * Props for the VirtualizedTable component
 */
interface FilteringWrapperProps<T extends Record<string, any> = Record<string, any>> {
  // Data array to display in the table
  data: T[];
  // Column definitions for table structure
  columns: TableColumn<T>[];
  // Optional row click handler
  onRowClick?: (row: T) => void;
  // Optional handler for action button clicks
  onActionClick?: (action: string, row: T) => void;
  // Action configurations for each row
  actionConfigs?: (row: T) => any[];
  // ID of the currently selected item for highlighting
  selectedItemId?: string | number;
  // Handler for when editable cell values change
  onCellValueChange?: (rowIndex: number, columnKey: string, newValue: any) => void;
  // Optional callback to expose filter change handler to parent component
  onFilterHandlerReady?: (handleFilterChange: (columnKey: string, values: any) => void) => void;
  // Global search text for highlighting (optional)
  globalSearchText?: string;
  // Whether the table is in item loading state
  isItemLoading?: boolean;
  // Accordion configuration for column grouping
  accordionConfig?: {
    groups: Array<{
      id: string;
      name: string;
      color: string;
      textColor: string;
    }>;
  }
  // Filter configuration object containing all filter-related config options
  filterConfig?: FilterConfig<T>;
  // Table configuration object containing all table-related config options
  tableConfig?: TableConfig<T>;
  // View toggle configuration for switching between table and calendar views
  viewToggleConfig?: {
    value: number; // 0 for first option, 1 for second option
    optionOne: string;
    optionTwo: string;
    iconOne: LucideIcon;
    iconTwo: LucideIcon;
    onChange: (value: number) => void;
    disabled?: boolean;
    className?: string;
  };
  // Callback for when filter apply button is clicked
  onFilterApply?: (key: string, items: string[], type: string, columnConfig?: { filterApiParams?: { text?: string; number?: { from: string; to: string }; date?: { start: string; end: string }; isArray?: boolean; valueField?: 'id' | 'item' } }) => void;
  /** When table header sort changes, called with API sort spec e.g. "arv:asc" or undefined when cleared. Use to refetch with sort + filters. */
  onSortChange?: (sortSpec: string | undefined) => void;
  /** When set, pagination is driven by the API: total/page/limit from server, onPageChange triggers refetch. Table shows one page and uses totalItemCount for "X of Y". */
  serverPagination?: { total: number; page: number; limit: number; onPageChange: (page: number) => void };
  // Unique value facets from the main fetch (e.g. { company_unique_values: [{id, title, count}], ... }). Columns with uniqueValues use this for filter options.
  filterUniqueValues?: FilterUniqueValuesMap;
  /** When globalSearchServerSide is true in filterConfig, parent passes these. Search term is sent as "search" to API; data is already filtered server-side. */
  serverSearchTerm?: string;
  onServerSearchChange?: (term: string) => void;
  /** Total count from API when using server-side global search (for pill "X of Y" display). */
  serverSearchTotal?: number;
  /** When showIndependentDateFilter is true, called when the user changes the date range. Use to refetch with month (e.g. YYYY-MM from start). */
  onIndependentDateFilterChange?: (start: Date | null, end: Date | null) => void;
  // Calendar configuration for calendar view
  calendarConfig?: {
    startDateKey: string;
    endDateKey: string;
    nameKey?: string;
    onProjectClick?: (project: T) => void;
    limitStartDate?: Date;
    limitEndDate?: Date;
  };
  // Kanban configuration for kanban view
  kanbanConfig?: {
    columnKey: string;
    cardKey: string;
    cardTitle?: string;
    cardContent?: string;
    dateKey?: string;
    minCards?: number;
    hideEmptyColumns?: boolean;
    manualSorting?: boolean;
    sortableColumns?: string[];
    columns?: ColumnConfig[];
    kanbanDragEnd?: (updatedData: T[]) => void;
    handleCardActions?: (action: string, data: T) => void;
    /** Called after drop: item, column key, row index, then kanbanUpdateContext { data, groupedData, sourceColumn, targetColumn }. */
    onItemUpdate?: (
      item: T,
      newColumnKey: string,
      newRowIndex: number,
      kanbanUpdateContext: KanbanUpdateContext<T>
    ) => void | Promise<void>;
    /** Item IDs (cardKey values) that are updating; those cards show a loading state */
    loadingItemIds?: string[];
    /** Optional custom card UI (e.g. project board rich card) */
    cardTemplate?: React.ComponentType<{ data: T; onAction?: (action: string) => void }>;
  };
  // SubHeadings configuration for grouped view
  subheadingsConfig?: {
    columnKey: string;
    groups: Array<{ key: string; label: string }>;
    /** Hide per-group subheading rows; see `SubHeadingsContainer` `listView`. */
    listView?: boolean;
    subheadingsDragEnd?: (updatedData: T[]) => void;
    manualSorting?: boolean;
    idKey?: string;
    onSubheadingsItemUpdate?: (
      ctx: SubheadingsUpdateContext<T>
    ) => void | Promise<void>;
    loadingItemIds?: string[];
    isManualOnChangeRef?: React.MutableRefObject<boolean>;
  };
  /**
   * Render `subheadingsConfig` without `viewToggleConfig` (subheadings-only layout).
   * When false/omitted, subheadings show only when `viewToggleConfig.value === 0`.
   */
  forceSubheadingsView?: boolean;
  // Whether to hide table, kanban, and calendar displays (only show filters)
  noTableDisplay?: boolean;
};
////////////////////////////////////
// Component Implementation: Main table logic
////////////////////////////////////

/**
 * High-performance virtualized table component
 * Supports sorting, filtering, pagination, and virtualization
 * 
 * @template T - The type of data items in the table
 * @param {VirtualizedTableProps<T>} props - Component props
 * @returns {JSX.Element} Complete table component
 * 
 * @example
 * ```tsx
 * <VirtualizedTable
 *   data={items}
 *   columns={tableColumns}
 *   onRowClick={handleRowClick}
 *   tableHeight={400}
 *   rowHeight={40}
 * />
 * ```
 */
export function FilteringWrapper<T extends Record<string, any> = Record<string, any>>({
  data,
  columns,
  onRowClick,
  onActionClick,
  actionConfigs,
  selectedItemId,
  onCellValueChange,
  globalSearchText,
  isItemLoading,
  accordionConfig,
  filterConfig,
  tableConfig,
  viewToggleConfig,
  calendarConfig,
  kanbanConfig,
  subheadingsConfig,
  forceSubheadingsView = false,
  noTableDisplay = false,
  onFilterApply,
  onSortChange,
  serverPagination,
  filterUniqueValues,
  serverSearchTerm,
  onServerSearchChange,
  serverSearchTotal,
  onIndependentDateFilterChange,
}: FilteringWrapperProps<T>) {
  // Get current pathname
  const pathname = usePathname();


  // Reset all internal state when navigation occurs
  useEffect(() => {
    setInternalSearchText('');
    // resetPage() is already called within hook initializations if needed, 
    // but we might need to manually trigger resets for hooks that store state.
  }, [pathname]);
  
  // Extract filter config values with defaults
  const {
    initialSortKey,
    initialPaginationMode = false,
    itemsPerPage = 20,
    sideFilterButton,
    showPill = true,
    showIndependentDateFilter = true,
    showDateFilterHeader = false,
    headerColumns,
    searchPlaceholder = "search...",
    hideTopLevelFilterSorting = false,
    hideTopLevelFiltering = false,
    hideTopLevelSearch = false,
    autoApplyDropdown,
    showBadgesDropdown,
    rangeOpen,
    searchHighlightStyle = "bg-yellow-200 font-medium px-0 rounded text-inherit",
  } = filterConfig || {};

  // Extract table config values with defaults
  const {
    actionMode = 'inline',
    editableColumns,
    groupStylerConfig,
    rowStyler,
  } = tableConfig || {};
  ////////////////////////////////////
  // Refs: Virtualized list reference for scroll control
  ////////////////////////////////////
  
  // Reference to the virtualized list for scroll control
  const listRef = useRef<FixedSizeList | VariableSizeList>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  ////////////////////////////////////
  // Row Height State: Track calculated row height - REMOVED
  ////////////////////////////////////


  ////////////////////////////////////
  // Row Expansion: Manage expandable row state  - REMOVED
  ////////////////////////////////////



  ////////////////////////////////////
  // Internal Search State: Manage global search results
  ////////////////////////////////////
  
  // Internal search text state (manages search input in RowFilters)
  const [internalSearchText, setInternalSearchText] = useState<string>('');
  
  // Server-side global search: parent owns search term and data is already filtered by API
  const isServerSearch = serverSearchTerm !== undefined && onServerSearchChange !== undefined;
  // Use either external globalSearchText or internal search text (or server-controlled term)
  const effectiveSearchText = globalSearchText ?? (isServerSearch ? serverSearchTerm : internalSearchText) ?? '';

  // Derive search results: server-side => use data as-is; client-side => run performGlobalSearch
  const searchResults = useMemo(() => {
    if (isServerSearch) return data;
    if (effectiveSearchText && effectiveSearchText.trim()) {
      const searchableColumns = columns.filter(col => col.isSearchable !== false) as SearchableColumn<T>[];
      const results = performGlobalSearch(
        data,
        effectiveSearchText,
        searchableColumns,
        { ...DEFAULT_SEARCH_CONFIG, debounceDelay: 300 }
      );
      return results.results.map(result => result.item);
    }
    return data;
  }, [isServerSearch, effectiveSearchText, data, columns]);

  ////////////////////////////////////
  // Pagination Hook: Manage pagination state and logic
  ////////////////////////////////////
  
  // Initialize pagination with temporary total items (will be updated after filtering)
  const {
    currentPage,
    totalPages,
    usePagination,
    handlePageChange,
    togglePaginationMode,
    resetPage
  } = useTablePagination({
    initialPaginationMode,
    itemsPerPage,
    totalItems: searchResults.length, // Will be updated after filtering
    listRef: listRef as React.RefObject<VariableSizeList>
  });
  
  ////////////////////////////////////
  // Filtering Hook: Manage filtering state and logic
  ////////////////////////////////////
  
  // Initialize filtering with search results (not original data)
  const {
    filters,
    handleFilterChange,
    clearAllFilters,
    filteredData,
    getFilteredDataExcludingColumn
  } = useTableFiltering({
    data: searchResults, // Use search results instead of original data
    columns,
    listRef: listRef as React.RefObject<FixedSizeList | VariableSizeList>,
    usePagination,
    resetPage
  });

  // Reset all internal state when navigation occurs (only clear internal search when not server-side)
  useEffect(() => {
    if (!isServerSearch) setInternalSearchText('');
    clearAllFilters();
    resetPage();
  }, [pathname, clearAllFilters, resetPage, isServerSearch]);

  const dateFilterColumn = useMemo(
    () => columns.find((col) => col.isDateField) || columns[0],
    [columns]
  );
  const handleIndependentDateFilterChange = useCallback(
    (columnKey: string, values: any) => {
      handleFilterChange(columnKey, values);
      if (
        showIndependentDateFilter &&
        onIndependentDateFilterChange &&
        columnKey === dateFilterColumn.key
      ) {
        const start = values?.start ?? null;
        const end = values?.end ?? null;
        onIndependentDateFilterChange(start, end);
      }
    },
    [
      handleFilterChange,
      showIndependentDateFilter,
      onIndependentDateFilterChange,
      dateFilterColumn.key,
    ]
  );

  // Initialize accordion column management - Up in level for button communication with child components
  const {
    visibleColumns,
    handleGroupToggle,
    openGroups,
    hasAccordion
  } = useAccordionColumns(columns, accordionConfig);
  
  ////////////////////////////////////
  // Sorting Hook: Manage sorting state and logic
  ////////////////////////////////////
  
  // Initialize sorting with filtered data
  const {
    sortConfig,
    handleSort,
    sortedData
  } = useTableSorting({
    initialSortKey,
    columns,
    data: filteredData,
    listRef: listRef as React.RefObject<FixedSizeList | VariableSizeList>,
    usePagination,
    resetPage,
    onSortChange,
  });

  ////////////////////////////////////
  // Server-driven data: bypass client-side filter/sort output when API handles it.
  // The hooks above (useTableFiltering, useTableSorting) still execute because React
  // hooks cannot be conditional, but their computed output is discarded here.
  // Their state (filters, sortConfig) is still used by pill/header filter UI.
  ////////////////////////////////////
  const displayData = serverPagination ? data : sortedData;
  const displayFilteredData = serverPagination ? data : filteredData;

  ////////////////////////////////////
  // Main Render: Complete table structure
  ////////////////////////////////////


  // Determine current view mode
  // Default to table view if no viewToggleConfig is provided
  // SubHeadings view only works if subheadingsConfig is provided
  const currentViewMode = viewToggleConfig?.value;
  const isAlternativeView = currentViewMode === 1;
  const isKanbanView = isAlternativeView && kanbanConfig !== undefined;
  const isCalendarView = isAlternativeView && calendarConfig !== undefined && !isKanbanView;
  // SubHeadings: explicit force (admin list) OR grouped view toggle (value 0)
  const isSubHeadingsView =
    subheadingsConfig !== undefined &&
    (forceSubheadingsView || (viewToggleConfig !== undefined && currentViewMode === 0));

  return (
    <div className="flex flex-col h-full gap-0 p-0 relative">
      {/* Hidden measurement component for accurate row height calculation (only when dynamic height is enabled) - REMOVED */}

      {(showPill || !hideTopLevelFiltering || showIndependentDateFilter || viewToggleConfig) && (
      <div className="w-full flex flex-row justify-between mb-4 gap-2 md:gap-0">
        {showPill && (
        <PillFilter
          columns={hasAccordion ? visibleColumns : (headerColumns as TableColumn<T>[] || visibleColumns)}
          activeFilters={filters}
          handleFilterChange={handleFilterChange}
          autoApplyDropdown={autoApplyDropdown}
          showBadgesDropdown={showBadgesDropdown}
          rangeOpen={rangeOpen}
          searchTerm={effectiveSearchText}
          isSearching={false}
          hasSearchResults={effectiveSearchText.length > 0}
          onSearchTermChange={isServerSearch ? onServerSearchChange! : setInternalSearchText}
          onClearSearch={isServerSearch ? () => onServerSearchChange!('') : () => setInternalSearchText('')}
          searchResultsCount={isServerSearch ? (serverSearchTotal ?? data.length) : searchResults.length}
          totalItems={isServerSearch ? (serverSearchTotal ?? data.length) : searchResults.length}
          onFilterApply={onFilterApply}
          filterUniqueValues={filterUniqueValues}
        />
        )}
      {/* View Toggle Button */}
      {viewToggleConfig && (
        <div className="w-fit flex justify-end ml-auto">
          <ViewToggleButton
            value={viewToggleConfig.value}
            optionOne={viewToggleConfig.optionOne}
            optionTwo={viewToggleConfig.optionTwo}
            iconOne={viewToggleConfig.iconOne}
            iconTwo={viewToggleConfig.iconTwo}
            onChange={viewToggleConfig.onChange}
            disabled={viewToggleConfig.disabled}
            className={viewToggleConfig.className}
          />
        </div>
      )}




          <div className="flex flex-row gap-2 items-center md:mb-4">

            {!hideTopLevelFiltering && (
              <HeaderFiltersWrapper
                columns={headerColumns}
                activeFilters={filters}
                handleFilterChange={handleFilterChange}
                data={data}
                filteredData={displayFilteredData}
                getFilteredDataExcludingColumn={getFilteredDataExcludingColumn}
                autoApplyDropdown={autoApplyDropdown}
                showBadgesDropdown={showBadgesDropdown}
                rangeOpen={rangeOpen}
                handleSort={handleSort}
                sortConfig={sortConfig}
                searchPlaceholder={searchPlaceholder}
                onGlobalSearchResults={(results) => {}}
                onGlobalSearchTextChange={(searchText) => setInternalSearchText(searchText)}
                hideTopLevelFilterSorting={hideTopLevelFilterSorting}
                hideTopLevelSearch={hideTopLevelSearch}
                isHeadLevel={true}
                isSubHeadingsView={isSubHeadingsView}
                filterUniqueValues={filterUniqueValues}
                onFilterApply={onFilterApply}
              />
            )}


            {showIndependentDateFilter && (
            <DateFilterButton
            column={dateFilterColumn}
            activeFilters={filters}
            onFilterChange={handleIndependentDateFilterChange}
            buttonText="Filter by Date"
            width="200px"
            showDateFilterHeader={showDateFilterHeader}
            />
            )}
          </div>
      </div>
      )}

      {isItemLoading && (
        <div className="flex items-center justify-center h-full absolute inset-0">
          <LoadingSpinner />
        </div>
      )}


      {/* Zone Filters - conditionally rendered based on sideFilterButton prop */}
      {/* Group Indicators - positioned above the table uses the table header (for filters) with showFilterTitle set to false for style #2 and with headerColumns const instead of tableColumns */}
      <div className="flex flex-row gap-2 items-center justify-between px-2">
        {sideFilterButton && (
            <ZoneFilters 
              data={data} 
              handleFilterChange={handleFilterChange} 
              filters={filters} 
              zoneField={sideFilterButton.field}
              label={sideFilterButton.label}
            />
          )}

        <GroupIndicators
          groups={accordionConfig?.groups || []}
          openGroups={openGroups}
          onGroupToggle={handleGroupToggle}
          scrollContainer={scrollContainerRef.current || undefined}
        />
      </div>
      

      {/* TABLE HEADER AND ROWS LIST CONTAINER
      contain the table header and the table rows list in a flex-col
      this allows the table header to be away from the scroll container, being visible all the time.
      */}
      
      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        {noTableDisplay ? (
          // For other routes with noTableDisplay, render nothing
          null
        ) : isKanbanView && kanbanConfig ? (
          /* Kanban View - replaces only the table component */
          <KanbanWrapper
            initialData={data}
            filteredData={displayFilteredData}
            onUpdate={kanbanConfig.kanbanDragEnd || (() => {})}
            handleCardActions={kanbanConfig.handleCardActions || (() => {})}
            onItemUpdate={kanbanConfig.onItemUpdate}
            loadingItemIds={kanbanConfig.loadingItemIds}
            columnKey={kanbanConfig.columnKey}
            cardKey={kanbanConfig.cardKey}
            cardTitle={kanbanConfig.cardTitle}
            cardContent={kanbanConfig.cardContent}
            dateKey={kanbanConfig.dateKey}
            minCards={kanbanConfig.minCards}
            hideEmptyColumns={kanbanConfig.hideEmptyColumns}
            manualSorting={kanbanConfig.manualSorting}
            sortableColumns={kanbanConfig.sortableColumns}
            columns={kanbanConfig.columns}
            cardTemplate={kanbanConfig.cardTemplate}
          />
        ) : isCalendarView && calendarConfig ? (
          /* Calendar View */
          <CalendarContainer
            projects={displayFilteredData}
            startDateKey={calendarConfig.startDateKey}
            endDateKey={calendarConfig.endDateKey}
            nameKey={calendarConfig.nameKey || 'name'}
            onProjectClick={calendarConfig.onProjectClick}
            limitStartDate={calendarConfig.limitStartDate}
            limitEndDate={calendarConfig.limitEndDate}
          />
        ) : isSubHeadingsView ? (
          /* SubHeadings View */
          <SubHeadingsContainer
          columns={columns}
          listRef={listRef}
          scrollContainerRef={scrollContainerRef}
          currentPage={currentPage}
          onRowClick={onRowClick}
          onActionClick={onActionClick}
          actionConfigs={actionConfigs}
          effectiveSearchText={effectiveSearchText}
          selectedItemId={selectedItemId}
          onCellValueChange={onCellValueChange}
          accordionConfig={accordionConfig}
          visibleColumns={visibleColumns}
          sortedData={displayData}
          usePagination={usePagination}
          handlePageChange={handlePageChange}
          togglePaginationMode={togglePaginationMode}
          sortConfig={sortConfig}
          handleSort={handleSort}
          filters={filters}
          handleFilterChange={handleFilterChange}
          filteredData={displayFilteredData}
          getFilteredDataExcludingColumn={getFilteredDataExcludingColumn}
          data={data}
          handleGroupToggle={handleGroupToggle}
          openGroups={openGroups}
          isItemLoading={isItemLoading}
          tableConfig={tableConfig}
          filterConfig={filterConfig}
          filterUniqueValues={filterUniqueValues}
          onFilterApply={onFilterApply}
          groupByKey={subheadingsConfig?.columnKey || kanbanConfig?.columnKey || 'status'}
          groupsConfig={subheadingsConfig?.groups}
          subheadingsDragEnd={subheadingsConfig?.subheadingsDragEnd || (() => {})}
          manualSorting={subheadingsConfig?.manualSorting}
          idKey={subheadingsConfig?.idKey}
          onSubheadingsItemUpdate={subheadingsConfig?.onSubheadingsItemUpdate}
          loadingItemIds={subheadingsConfig?.loadingItemIds}
          isManualOnChangeRef={subheadingsConfig?.isManualOnChangeRef}
          listView={subheadingsConfig?.listView}
          />
        ) : (
          /* Table View */
          <VirtualizedTableComponent
            columns={columns}
            listRef={listRef}
            scrollContainerRef={scrollContainerRef}
            currentPage={serverPagination ? serverPagination.page : currentPage}
            onRowClick={onRowClick}
            onActionClick={onActionClick}
            actionConfigs={actionConfigs}
            effectiveSearchText={effectiveSearchText}
            selectedItemId={selectedItemId}
            onCellValueChange={onCellValueChange}
            accordionConfig={accordionConfig}
            visibleColumns={visibleColumns}
            sortedData={displayData}
            usePagination={usePagination}
            handlePageChange={serverPagination?.onPageChange ?? handlePageChange}
            togglePaginationMode={togglePaginationMode}
            totalItemCount={serverPagination?.total}
            itemsPerPageOverride={serverPagination?.limit}
            sortConfig={sortConfig}
            handleSort={handleSort}
            filters={filters}
            handleFilterChange={handleFilterChange}
            filteredData={displayFilteredData}
            getFilteredDataExcludingColumn={getFilteredDataExcludingColumn}
            data={data}
            handleGroupToggle={handleGroupToggle}
            openGroups={openGroups}
            isItemLoading={isItemLoading}
            tableConfig={tableConfig}
            filterConfig={filterConfig}
            filterUniqueValues={filterUniqueValues}
            onFilterApply={onFilterApply}
          />
        )}
      </div>
    </div>

  );
} 