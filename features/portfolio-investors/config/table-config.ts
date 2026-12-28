/**
 * Investors Table Configuration
 * 
 * Purpose: Defines column structure and formatting for investors virtualized table
 * Used in: Investors page with VirtualizedTable component
 * Why: Provides consistent column definitions with proper formatting
 * 
 * Columns: Name (contact person), Entity (investing org), Total Invested, Projects
 * (addresses as a list), Email; filters on project names via facets.
 * Name and Entity differ on purpose — one contact often fronts several entities.
 */

import React from "react";
import GroupBadges from "@/components/design/stellar-tooltip-badges/group-names/group-badges";
import { TableColumn } from "@/features/filtering-wrapper-multi-display/types";
import { ITEMS_PER_PAGE_OPTIONS } from "@/features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page";
import { User, Allocation } from "@/lib/types";
import { renderValueAsBadge } from "@/components/design/colored-badge";
import { formatDateOnly } from "@/lib/utils";

/** Same as `ITEMS_PER_PAGE_OPTIONS` for call sites that prefer a feature-local name. */
export const INVESTOR_ITEMS_PER_PAGE_OPTIONS = ITEMS_PER_PAGE_OPTIONS;

/**
 * Investor table data type for table items
 * Based on User type from lib/types.ts with calculated fields
 */
export interface InvestorTableItem extends Omit<User, 'name'> {
  // Link back to the investor org (when row is from orgs API)
  org_id?: string | null;
  /**
   * Contact person for the entity, not the entity itself — one person is often the
   * contact on several investing entities, so this repeats across rows. See `entityName`.
   * Can be a string or badge object with colors.
   */
  name?: string | { label: string; bg?: string | null; fg?: string | null } | null;
  /** The investing entity / org name ("Ellis Holdings LLC"). What makes a row unique. */
  entityName?: string | null;
  /** Investor-level note expiration (YYYY-MM-DD). Separate from per-allocation maturity dates. */
  noteExpirationDate?: string | null;
  // Calculated fields from allocations
  totalInvested?: number | null;
  /** Distinct project addresses (same as project "name" in the app) for this investor. */
  projectNames?: string[] | null;
  /** Kept for API/summary compatibility; not shown as the main projects column. */
  projectsCount?: number | null;
  noteMaturityDate?: string | null;
  allocations?: Allocation[];
}

////////////////////////////////////
// Centralized Column Definitions: All columns defined once
////////////////////////////////////

/**
 * Centralized column definitions for investors table
 * All columns are defined here and can be referenced by name
 */
export const allColumns: Record<string, TableColumn<InvestorTableItem>> = {
  name: {
    key: "name",
    name: "Name",
    sortable: true,
    // width: "200px",
    minWidth: "150px",
    isSearchable: true,
    // Excel-style value picker rather than a bare search box: facets come from the server
    // so the list covers every row, not just the current page.
    uniqueValues: { key: "name_unique_values" },
    filterApiParams: {
      text: "names",
      isArray: true,
      valueField: "id",
    },
    sticky: true,
    stickyPosition: 0,
    fixedWidth: 200,
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (value === null || value === undefined) return 'No name';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value, 'Default'),
  },

  entityName: {
    key: "entityName",
    name: "Entity",
    sortable: true,
    minWidth: "180px",
    isSearchable: true,
    uniqueValues: { key: "entity_name_unique_values" },
    filterApiParams: {
      text: "entity_names",
      isArray: true,
      valueField: "id",
    },
    formatter: (value) => {
      if (value === null || value === undefined || String(value).trim() === '') return 'No entity';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => {
      const text = value === null || value === undefined ? '' : String(value).trim();
      if (!text) {
        return React.createElement('span', { className: 'TableTextClass italic text-muted-foreground' }, 'No entity');
      }
      return React.createElement('div', { className: 'TableTextClass', title: text }, text);
    },
  },

  noteExpirationDate: {
    key: "noteExpirationDate",
    name: "Note Expiration",
    sortable: true,
    minWidth: "150px",
    isSearchable: false,
    isDateField: true,
    formatter: (value) => {
      if (!value) return 'Not set';
      return formatDateOnly(value) || 'Not set';
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) {
        return React.createElement(
          'span',
          { className: 'TableTextClass italic text-muted-foreground' },
          'Not set',
        );
      }
      const formatted = formatDateOnly(value);
      if (!formatted) {
        return React.createElement(
          'span',
          { className: 'TableTextClass italic text-muted-foreground' },
          'Not set',
        );
      }
      return React.createElement(
        'div',
        { className: 'TableTextClass' },
        formatted,
      );
    },
  },

  email: {
    key: "email",
    name: "Email",
    sortable: true,
    // width: "250px",
    minWidth: "200px",
    isSearchable: true,
    uniqueValues: { key: "email_unique_values" },
    filterApiParams: {
      text: "emails",
      isArray: true,
      valueField: "id",
    },
    formatter: (value) => {
      if (value === null || value === undefined) return 'No email';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) {
        return React.createElement('span', {
          className: 'TableTextClass italic'
        }, 'No email');
      }
      return React.createElement('div', {
        className: 'TableTextClass'
      }, String(value));
    },
  },

  totalInvested: {
    key: "totalInvested",
    name: "Total Invested",
    sortable: true,
    // width: "150px",
    minWidth: "130px",
    isSearchable: false,
    isNumberField: true,
    formatter: (value) => {
      if (value === null || value === undefined) return '$0';
      return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue = value === null || value === undefined 
        ? '$0' 
        : `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
      return React.createElement('div', {
        className: 'TableTextClass'
      }, displayValue);
    }
  },

  projectNames: {
    key: "projectNames",
    name: "Projects",
    sortable: true,
    minWidth: "240px",
    isSearchable: false,
    uniqueValues: { key: "project_names_unique_values" },
    filterApiParams: {
      text: "project_names",
      isArray: true,
      valueField: "id",
    },
    formatter: (value) => {
      if (value == null) return "—";
      if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => {
      const list = Array.isArray(value) ? value.filter(Boolean) : [];
      if (list.length === 0) {
        return React.createElement(
          "span",
          { className: "TableTextClass text-muted-foreground" },
          "—"
        );
      }
      return React.createElement(GroupBadges, {
        names: list,
        // Rows have a fixed height, so everything must fit on one line.
        maxVisible: 1,
        containerClassName: "flex min-w-0 items-center gap-2",
        tooltipTitle: "Remaining projects:",
        badgeClassName:
          "TableTextClass inline-flex items-center justify-start rounded border border-foreground/10 bg-background/50 shadow-sm px-2 py-0.5 text-xs font-medium text-foreground",
        badgeWidthClassName: "w-[140px]",
        overflowIndicator: "text",
      });
    },
  },

  // noteMaturityDate: {
  //   key: "noteMaturityDate",
  //   name: "Note Maturity Date",
  //   sortable: true,
  //   // width: "180px",
  //   minWidth: "150px",
  //   isSearchable: false,
  //   isDateField: true,
  //   formatter: (value) => {
  //     if (value === null || value === undefined) return 'N/A';
  //     try {
  //       const formatted = formatDateOnly(value);
  //       return formatted;
  //     } catch {
  //       return 'Invalid date';
  //     }
  //   },
  //   cellRenderer: (value): React.ReactElement | null => {
  //     if (!value) {
  //       return React.createElement('span', {
  //         className: 'TableTextClass italic'
  //       }, 'N/A');
  //     }
  //     try {
  //       const formatted = formatDateOnly(value);
  //       const displayValue = formatted;
  //       return React.createElement('div', {
  //         className: 'TableTextClass'
  //       }, displayValue);
  //     } catch {
  //       return React.createElement('span', {
  //         className: 'TableTextClass italic'
  //       }, 'Invalid date');
  //     }
  //   }
  // }
};

////////////////////////////////////
// Column Arrays: Reference columns by name from allColumns
////////////////////////////////////

/**
 * Helper function to create column arrays from allColumns
 */
function createColumnArray(keys: string[]): TableColumn<InvestorTableItem>[] {
  return keys.map(key => allColumns[key]).filter(Boolean) as TableColumn<InvestorTableItem>[];
}

/**
 * Columns to display in the table
 * Order determines display order
 */
export const tableColumns = createColumnArray([
  'name',
  'entityName',
  'totalInvested',
  'noteExpirationDate',
  'projectNames',
  'email',
]);

/**
 * Columns to display in the header (same as table columns for now)
 */
export const headerColumns = createColumnArray([
  'name',
  'entityName',
  'totalInvested',
  'noteExpirationDate',
  'projectNames',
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
  initialSortKey: "name" as const,
  
  // Filter dropdown configuration
  autoApplyDropdown: false,
  showBadgesDropdown: true,
  rangeOpen: false,
  
  // Search configuration
  searchPlaceholder: "Search investors by name, entity, email...",
  searchHighlightStyle: "bg-tertiary text-background font-medium px-0 rounded",
  hideTopLevelFilterSorting: true,
  hideTopLevelFiltering: true,
  /** Global pill search hits org name, display name, and admin email on the server. */
  globalSearchServerSide: true,
  
  // Header configuration
  headerColumns: headerColumns,
  
  // Filter controls configuration
  showPill: true,
  showIndependentDateFilter: false,
  
  // Pagination — dynamic `itemsPerPage` / callback merged in index (`usePersistedItemsPerPage`)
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
  
  // Projects column uses truncated badge row; keep dynamic height if wrapping occurs on narrow layouts
  dynamicRowHeight: true,
  tableHeight: undefined,
  emptyMessage: "No investors available",
  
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
