/**
 * Filter Configuration Types
 * 
 * Purpose: Type definitions for filter configuration object
 * Used in: VirtualizedTable component
 * Why: Provides type safety for filter configuration props
 */

import { TableColumn } from '../features/virtualized-table/types/table-column';

/**
 * Configuration object for VirtualizedTable filtering and search
 * Contains all filter-related configuration options
 */
export interface FilterConfig<T = any> {
  // Sorting configuration
  initialSortKey?: string;
  
  // Filter dropdown configuration
  autoApplyDropdown?: boolean;
  showBadgesDropdown?: boolean;
  rangeOpen?: boolean;
  
  // Search configuration
  searchPlaceholder?: string;
  searchHighlightStyle?: string;
  hideTopLevelFilterSorting?: boolean;
  hideTopLevelFiltering?: boolean;
  hideTopLevelSearch?: boolean;
  /** When true, global search is server-side: parent passes serverSearchTerm/onServerSearchChange and includes "search" in API params. When false (default), global search filters current page client-side only. */
  globalSearchServerSide?: boolean;
  
  // Header configuration
  headerColumns?: TableColumn<T>[];
  
  // Filter controls configuration
  showPill?: boolean;
  showIndependentDateFilter?: boolean;
  showDateFilterHeader?: boolean;
  
  // Side filter button (optional)
  sideFilterButton?: {
    field: string;
    label?: string;
  };
  
  // Pagination configuration
  initialPaginationMode?: boolean;
  itemsPerPage?: number;
  /** When set with length > 0 and `onItemsPerPageChange`, footer shows page-size controls. */
  itemsPerPageOptions?: number[];
  /** Parent updates `itemsPerPage` (and may persist). */
  onItemsPerPageChange?: (size: number) => void;
  hidePaginationSwitch?: boolean;
}
