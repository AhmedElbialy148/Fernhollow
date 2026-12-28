/**
 * Monthly Distributions Table Configuration
 * 
 * Purpose: Defines column structure and formatting for monthly distributions virtualized table
 * Used in: Monthly distributions page with VirtualizedTable component
 * Why: Provides consistent column definitions with proper formatting
 * 
 * Columns: Company, Investor, Property, Type, allocation_amount, Interest Rate, Accrued Interest, Payment Due, Status, Date
 */

import React from "react";
import { ITEMS_PER_PAGE_OPTIONS } from "@/features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page";
import { TableColumn } from "@/features/filtering-wrapper-multi-display/types";
import { StatusBadge } from "@/features/filtering-wrapper-multi-display/features/virtualized-table/components/rows/cell-status-badge";
import { capitalizeAllFirstLetters, formatDateOnly } from "@/lib/utils";
import { renderValueAsBadge } from "@/components/design/colored-badge";

/**
 * Monthly distribution data type for table items
 */
export interface MonthlyDistributionTableItem {
  id: string;
  company: string | { label: string; bg?: string | null; fg?: string | null };
  investor: string;
  property: string | { label: string; bg?: string | null; fg?: string | null };
  type: string;
  allocation_amount: number | null;
  interestRate: number | null;
  paidToDate: number | null;
  amount: number;
  accruedInterest: number | null;
  noteMaturityDate: string;
  status: string;
  date: string;
  rowType: "distribution" | "transaction" | "mortgage";
}

////////////////////////////////////
// Centralized Column Definitions: All columns defined once
////////////////////////////////////

/**
 * Centralized column definitions for monthly distributions table
 * All columns are defined here and can be referenced by name
 */
export const allColumns: Record<string, TableColumn<MonthlyDistributionTableItem>> = {
  company: {
    key: "company",
    name: "Company",
    sortable: true,
    // width: "150px",
    minWidth: "120px",
    isSearchable: true,
    sticky: true,
    stickyPosition: 0,
    fixedWidth: 150,
    uniqueValues: { key: "company_unique_values" },
    filterApiParams: { text: "company_names", isArray: true, valueField: "item" },
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (value === null || value === undefined) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value, 'Default')
  },

  investor: {
    key: "investor",
    name: "Investor",
    sortable: true,
    width: "150px",
    minWidth: "120px",
    isSearchable: true,
    isSearchFilter: true,
    filterApiParams: { text: "investor_search", isArray: false },
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value, 'Default')
  },

  property: {
    key: "property",
    name: "Property",
    sortable: true,
    width: "200px",
    minWidth: "150px",
    isSearchable: true,
    uniqueValues: { key: "property_unique_values" },
    filterApiParams: { text: "property", isArray: true, valueField: "item" },
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value, 'Default')
  },

  type: {
    key: "type",
    name: "Type",
    sortable: true,
    width: "120px",
    minWidth: "100px",
    isSearchable: true,
    uniqueValues: { key: "type_unique_values" },
    filterApiParams: { text: "type", isArray: true, valueField: "item" },
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) return renderValueAsBadge(null, 'Default');
      if (String(value) === 'Manual') {
        return React.createElement('span', {
          className: 'text-xs font-medium px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
        }, 'Manual');
      }
      if (String(value) === 'Mortgage') {
        return React.createElement('span', {
          className: 'text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
        }, 'Mortgage');
      }
      return React.createElement('div', {
        className: 'TableTextClass'
      }, String(value));
    }
  },

  allocation_amount: {
    key: "allocation_amount",
    name: "Allocation Amount",
    sortable: true,
    width: "120px",
    minWidth: "100px",
    isSearchable: false,
    isNumberField: true,
    filterApiParams: {
      number: { from: "allocation_amount_filter_from", to: "allocation_amount_filter_to" },
    },
    formatter: (value) => {
      if (value === null || value === undefined) return '—';
      return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue = value === null || value === undefined ? '—' : `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return React.createElement('div', {
        className: 'TableTextClass'
      }, displayValue);
    }
  },

  interestRate: {
    key: "interestRate",
    name: "Interest Rate",
    sortable: true,
    width: "120px",
    minWidth: "100px",
    isSearchable: false,
    isNumberField: true,
    filterApiParams: {
      number: { from: "interestRate_filter_from", to: "interestRate_filter_to" },
    },
    formatter: (value) => {
      if (value === null || value === undefined) return '—';
      return `${Number(value).toFixed(2)}%`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue = value === null || value === undefined ? '—' : `${Number(value).toFixed(2)}%`;
      return React.createElement('div', {
        className: 'TableTextClass'
      }, displayValue);
    }
  },

  accruedInterest: {
    key: "accruedInterest",
    name: "Accrued Interest",
    sortable: true,
    width: "140px",
    minWidth: "120px",
    isSearchable: false,
    filterable: false,
    formatter: (value) => {
      if (value === null || value === undefined) return '—';
      return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue = value === null || value === undefined ? '—' : `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return React.createElement('div', {
        className: 'TableTextClass'
      }, displayValue);
    }
  },

  paidToDate: {
    key: "paidToDate",
    name: "Paid to Date",
    sortable: true,
    width: "120px",
    minWidth: "100px",
    isSearchable: false,
    filterable: false,
    formatter: (value) => {
      if (value === null || value === undefined) return '—';
      return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue = value === null || value === undefined ? '—' : `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return React.createElement('div', {
        className: 'TableTextClass'
      }, displayValue);
    }
  },

  amount: {
    key: "amount",
    name: "Amount",
    sortable: true,
    width: "120px",
    minWidth: "100px",
    isSearchable: false,
    filterable: false,
    formatter: (value) => {
      if (value === null || value === undefined) return '$0.00';
      return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue = value === null || value === undefined 
        ? '$0.00' 
        : `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return React.createElement('div', {
        className: 'TableTextClass'
      }, displayValue);
    }
  },

  noteMaturityDate: {
    key: "noteMaturityDate",
    name: "Maturity Date",
    sortable: true,
    width: "120px",
    minWidth: "100px",
    isSearchable: false,
    isDateField: true,
    filterApiParams: {
      date: { start: "noteMaturityDate_filter_start", end: "noteMaturityDate_filter_end" },
    },
    formatter: (value) => {
      if (value === null || value === undefined || value === '') return '—';
      try {
        const formatted = formatDateOnly(value);
        return formatted;
      } catch {
        return String(value);
      }
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (value === null || value === undefined || value === '') {
        return React.createElement('span', {
          className: 'TableTextClass'
        }, '—');
      }
      try {
        const formatted = formatDateOnly(value);
        const displayValue = formatted;
        return React.createElement('div', {
          className: 'TableTextClass'
        }, displayValue);
      } catch {
        return React.createElement('div', {
          className: 'TableTextClass'
        }, String(value));
      }
    }
  },

  status: {
    key: "status",
    name: "Status",
    sortable: true,
    width: "120px",
    minWidth: "100px",
    isSearchable: false,
    uniqueValues: { key: "status_unique_values" },
    filterApiParams: { text: "status", isArray: true, valueField: "item" },
    formatter: (value) => {
      if (!value) return 'N/A';
      return capitalizeAllFirstLetters(String(value));
    },
    cellRenderer: (value): React.ReactElement | null => {
      return React.createElement(StatusBadge, { status: value });
    }
  },

  date: {
    key: "date",
    name: "Date",
    sortable: true,
    width: "120px",
    minWidth: "100px",
    isSearchable: false,
    isDateField: true,
    filterApiParams: {
      date: { start: "date_filter_start", end: "date_filter_end" },
    },
    formatter: (value) => {
      if (!value) return 'N/A';
      try {
        const formatted = formatDateOnly(value);
        return formatted;
      } catch {
        return String(value);
      }
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) {
        return React.createElement('span', {
          className: 'TableTextClass italic'
        }, 'N/A');
      }
      try {
        const formatted = formatDateOnly(value);
        const displayValue = formatted;
        return React.createElement('div', {
          className: 'TableTextClass'
        }, displayValue);
      } catch {
        return React.createElement('div', {
          className: 'TableTextClass'
        }, String(value));
      }
    }
  }
};

////////////////////////////////////
// Column Arrays: Reference columns by name from allColumns
////////////////////////////////////

/**
 * Helper function to create column arrays from allColumns
 */
function createColumnArray(keys: string[]): TableColumn<MonthlyDistributionTableItem>[] {
  return keys.map(key => allColumns[key]).filter(Boolean) as TableColumn<MonthlyDistributionTableItem>[];
}

/**
 * Columns to display in the table
 * Order determines display order
 */
export const tableColumns = createColumnArray([
  'company',
  'investor',
  'property',
  'type',
  'allocation_amount',
  'interestRate',
  'paidToDate',
  'amount',
  'accruedInterest',
  'noteMaturityDate',
  'status',
  'date'
]);

/**
 * Columns to display in the header (same as table columns for now)
 */
export const headerColumns = createColumnArray([
  'company',
  'investor',
  'property',
  'type',
  'allocation_amount',
  'interestRate',
  // 'paidToDate',
  // 'amount',
  // 'accruedInterest',
  'noteMaturityDate',
  'status',
  'date'
]);

////////////////////////////////////
// Filter Configuration
////////////////////////////////////

/**
 * Filter configuration object for FilteringWrapper component
 */
export const filterConfig = {
  // Sorting configuration
  initialSortKey: "date" as const,
  
  // Filter dropdown configuration
  autoApplyDropdown: false,
  showBadgesDropdown: true,
  rangeOpen: false,
  
  // // Search configuration
  hideTopLevelFilterSorting: true,
  hideTopLevelFiltering: true,

  // Header configuration
  headerColumns: headerColumns,

  // Filter controls: only the single date filter outside the table (no pill column filters, no top-level search/dropdowns)
  showPill: true,
  showIndependentDateFilter: true,
  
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
  emptyMessage: "No distributions available",
  
  // Loading configuration
  loading: undefined,
  loadingStateShimmer: true,
  
  // Row expansion configuration
  rowExpansion: undefined,
  
  // Action configuration
  actionMode: 'inline' as const,
  
  // Selection and editing
  editableColumns: ['status'],
  
  // Styling configuration
  groupStylerConfig: undefined,
  rowStyler: (rowData: MonthlyDistributionTableItem): string => {
    if (rowData.rowType === 'transaction') {
      return 'bg-blue-500/10 dark:bg-blue-950/20';
    }
    if (rowData.rowType === 'mortgage') {
      return 'bg-amber-500/10 dark:bg-amber-950/20';
    }
    return '';
  },
};
