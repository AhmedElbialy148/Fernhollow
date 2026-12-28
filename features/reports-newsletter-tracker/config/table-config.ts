/**
 * Newsletter Tracker Table Configuration
 * 
 * Purpose: Defines column structure and formatting for newsletter tracker virtualized table
 * Used in: Newsletter tracker page with VirtualizedTable component
 * Why: Provides consistent column definitions with proper formatting
 * 
 * Columns: Company, Investor, Property, Email
 */

import React from "react";
import { Home, Building } from "lucide-react";
import { ITEMS_PER_PAGE_OPTIONS } from "@/features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page";
import { TableColumn } from "@/features/filtering-wrapper-multi-display/types";
import { renderValueAsBadge } from "@/components/design/colored-badge";

/**
 * Newsletter tracker data type for table items
 */
export interface NewsletterTrackerTableItem {
  id: string;
  company: string | { label: string; bg?: string | null; fg?: string | null };
  investor: string;
  property: string | { label: string; bg?: string | null; fg?: string | null };
  email: string;
  company_color_bg?: string | null;
  company_color_text?: string | null;
  property_color_bg?: string | null;
  property_color_text?: string | null;
}

////////////////////////////////////
// Centralized Column Definitions: All columns defined once
////////////////////////////////////

/**
 * Centralized column definitions for newsletter tracker table
 * All columns are defined here and can be referenced by name
 */
export const allColumns: Record<string, TableColumn<NewsletterTrackerTableItem>> = {
  company: {
    key: "company",
    name: "Company",
    sortable: true,
    filterable: true,
    width: "250px",
    minWidth: "220px",
    isSearchable: true,
    uniqueValues: { key: "company_unique_values" },
    filterApiParams: { text: "company_ids", isArray: true, valueField: "id" },
    sticky: true,
    stickyPosition: 0,
    fixedWidth: 150,
    filterIcon: Building,
    formatter: (value) => {
      if (value === null || value === undefined) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value, 'Default')
  },

  investor: {
    key: "investor",
    name: "Investor",
    sortable: true,
    filterable: true,
    width: "150px",
    minWidth: "120px",
    isSearchable: true,
    uniqueValues: { key: "investor_unique_values" },
    filterApiParams: { text: "investor_ids", isArray: true, valueField: "id" },
    formatter: (value) => {
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) {
        return React.createElement('span', {
          className: 'TableTextClass italic'
        }, 'N/A');
      }
      return React.createElement('div', {
        className: 'TableTextClass'
      }, String(value));
    }
  },

  property: {
    key: "property",
    name: "Property",
    sortable: true,
    filterable: true,
    // width: "200px",
    minWidth: "150px",
    isSearchable: true,
    isSearchFilter: true,
    filterApiParams: { text: "property_search", isArray: false },
    filterIcon: Home,
    formatter: (value) => {
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value, 'Default')
  },

  email: {
    key: "email",
    name: "Email",
    sortable: true,
    filterable: true,
    width: "200px",
    minWidth: "150px",
    isSearchable: true,
    isSearchFilter: true,
    filterApiParams: { text: "email_search", isArray: false },
    formatter: (value) => {
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) {
        return React.createElement('span', {
          className: 'TableTextClass italic'
        }, 'N/A');
      }
      return React.createElement('a', {
        className: 'TableTextClass text-primary hover:underline',
        href: `mailto:${value}`,
        onClick: (e) => e.stopPropagation() // Prevent row click when clicking email
      }, String(value));
    }
  }
};

////////////////////////////////////
// Column Arrays: Reference columns by name from allColumns
////////////////////////////////////

/**
 * Helper function to create column arrays from allColumns
 */
function createColumnArray(keys: string[]): TableColumn<NewsletterTrackerTableItem>[] {
  return keys.map(key => allColumns[key]).filter(Boolean) as TableColumn<NewsletterTrackerTableItem>[];
}

/**
 * Columns to display in the table
 * Order determines display order
 */
export const tableColumns = createColumnArray([
  'company',
  'investor',
  'property',
  'email'
]);

/**
 * Columns to display in the header (all columns for sort + filter)
 */
export const headerColumns = createColumnArray([
  'company',
  'investor',
  'property',
  'email',
]);

////////////////////////////////////
// Filter Configuration
////////////////////////////////////

/**
 * Filter configuration object for FilteringWrapper component
 */
export const filterConfig = {
  // Sorting configuration
  initialSortKey: "investor" as const,
  
  // Filter dropdown configuration
  autoApplyDropdown: false,
  showBadgesDropdown: true,
  rangeOpen: false,
  
  // Search configuration: server-side global search
  searchPlaceholder: "Search by company, investor, property or email...",
  searchHighlightStyle: "bg-tertiary text-background font-medium px-0 rounded",
  hideTopLevelFilterSorting: true,
  hideTopLevelFiltering: false,
  globalSearchServerSide: true,
  
  // Header configuration
  headerColumns: headerColumns,
  
  // Filter controls configuration
  showPill: false,
  showIndependentDateFilter: false,
  
  // Pagination — dynamic values merged in index
  initialPaginationMode: true,
  itemsPerPage: 25,
  itemsPerPageOptions: [...ITEMS_PER_PAGE_OPTIONS],
  hidePaginationSwitch: true,
};

////////////////////////////////////
// Table Configuration
////////////////////////////////////

/**
 * Table configuration object for FilteringWrapper component
 */
export const tableConfig = {
  // Row height configuration
  rowHeight: 40,
  minRowHeight: 40,
  
  // Display configuration
  dynamicRowHeight: false,
  tableHeight: undefined,
  emptyMessage: "No newsletter subscribers available",
  
  // Loading configuration
  loading: undefined,
  loadingStateShimmer: true,
  
  // Row expansion configuration
  rowExpansion: undefined,
  
  // Action configuration
  actionMode: 'inline' as const,
  
  // Selection and editing
  editableColumns: undefined,
  
  // Styling configuration
  groupStylerConfig: undefined,
  rowStyler: undefined,
};
