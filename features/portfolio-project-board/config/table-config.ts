/**
 * Project Board Table Configuration
 * 
 * Purpose: Defines column structure and formatting for project board virtualized table
 * Used in: Project board page with VirtualizedTable component
 * Why: Provides consistent column definitions with proper formatting
 * 
 * Columns: Address, Owner, Lender, Title, Closing/Sale dates, Purchase Price, Rehab Budget, ARV, Mortgage, …
 */

import React from "react";
import { TableColumn } from "@/features/filtering-wrapper-multi-display/types";
import { Project } from "@/lib/types";
import { StatusBadge } from "@/features/filtering-wrapper-multi-display/features/virtualized-table/components/rows/cell-status-badge";
import { capitalizeAllFirstLetters } from "@/lib/utils";
import { CLOSEOUT_CLEAR_LABEL, CLOSEOUT_NEEDED_LABEL } from "@/lib/constants";
import { renderValueAsBadge } from "@/components/design/colored-badge";

/**
 * What "Leverage %" measures. Shown on hover because the word suggests the bank loan
 * alone, while the figure also includes investor notes.
 */
const LEVERAGE_HINT =
  "Total loan-to-ARV: (bank loan + investor principal + unpaid accrued interest) / ARV. It includes private investor notes, not just the mortgage.";

/**
 * Project board data type for table items
 * Based on Project type from lib/types.ts
 */
export interface ProjectBoardTableItem extends Omit<Project, 'address'> {
  // Owner and Lender can be derived from allocations or company
  // For now, we'll use placeholders that can be populated from data
  address?: string | { label: string; bg?: string | null; fg?: string | null };
  owner?: string | { label: string; bg?: string | null; fg?: string | null } | null;
  lender?: string | { label: string; bg?: string | null; fg?: string | null } | null;
  titleCompany?: string | { label: string; bg?: string | null; fg?: string | null } | null;
  /** Display string for StatusBadge / filters (from `project_status.name`). */
  status?: string;
  /**
   * Filed under Closed Properties but the closeout flow never ran, so investors still
   * hold live allocations. Computed server-side — see `projectNeedsCloseout`.
   */
  needs_closeout?: boolean;
}

////////////////////////////////////
// Centralized Column Definitions: All columns defined once
////////////////////////////////////

/**
 * Centralized column definitions for project board table
 * All columns are defined here and can be referenced by name
 */
export const allColumns: Record<string, TableColumn<ProjectBoardTableItem>> = {
  address: {
    key: "address",
    name: "Address",
    sortable: true,
    width: "250px",
    minWidth: "200px",
    headerWidth: "282px", // 250px + 32px
    headerMinWidth: "232px", // 200px + 32px
    isSearchable: true,
    sticky: true,
    stickyPosition: 0,
    fixedWidth: 250,
    isSearchFilter: true,
    filterApiParams: {
      text: 'address_search',
      isArray: false,
    },
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (value === null || value === undefined) return 'No address';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value, 'No address'),
  },

  owner: {
    key: "owner",
    name: "Owner",
    sortable: true,
    width: "150px",
    minWidth: "120px",
    isSearchable: true,
    uniqueValues: { key: "company_unique_values" },
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value),
    // getDropdownItems: async (columnKey: string) => {
    //   const apiUrl = `/api/companies?limit=1000`;
    //   try {
    //     const response = await fetch(apiUrl);
    //     if (!response.ok) {
    //       throw new Error(`Failed to fetch dropdown items: ${response.statusText}`);
    //     }
    //     const result = await response.json();
    //     // Map companies to the format expected by the filter component: [{ id: string, item: string, count?: number }]
    //     // We use the company name as the 'item' value for display, and include the id for data tracking
    //     return (result.data || []).map((company: { id: string, name: string, projects_count?: number }) => ({
    //       id: company.id,
    //       item: company.name,
    //     }));
    //   } catch (error) {
    //     console.error(`Error fetching dropdown items for ${columnKey}:`, error);
    //     return [];
    //   }
    // },
    filterApiParams: {
      text: 'company_ids',
      isArray: true,
      valueField: 'id'
    }
  },

  lender: {
    key: "lender",
    name: "Lender",
    sortable: true,
    width: "150px",
    minWidth: "120px",
    isSearchable: true,
    uniqueValues: { key: "lender_unique_values" },
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value),
    getDropdownItems: async (columnKey: string) => {
      const apiUrl = `/api/orgs?limit=1000&org_type=lender&includeAdmins=true`;
      try {
        const response = await fetch(apiUrl);
        if (!response.ok) {
          throw new Error(`Failed to fetch dropdown items: ${response.statusText}`);
        }
        const result = await response.json();
        // Map organizations to the format expected by the filter component: [{ id: string, item: string }]
        // Use the admin member's ID and name, or fall back to org ID and name
        return (result.data || []).map((org: { id: string, name: string, members: { id: string, name: string }[] }) => ({
          id: org.members?.[0]?.id || org.id,
          item: org.members?.[0]?.name || org.name,
        }));
      } catch (error) {
        console.error(`Error fetching dropdown items for ${columnKey}:`, error);
        return [];
      }
    },
    filterApiParams: {
      text: 'lender_ids',
      isArray: true,
      valueField: 'id'
    }
  },

  purchasePrice: {
    key: "purchase_price",
    name: "Purchase Price",
    sortable: true,
    width: "140px",
    minWidth: "120px",
    isSearchable: false,
    isNumberField: true,
    formatter: (value) => {
      if (value === null || value === undefined) return "$0";
      return `$${Number(value).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue =
        value === null || value === undefined
          ? "$0"
          : `$${Number(value).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
      return React.createElement("div", { className: "TableTextClass" }, displayValue);
    },
    filterApiParams: {
      number: {
        from: "purchase_price_filter_from",
        to: "purchase_price_filter_to",
      },
    },
  },

  rehabBudget: {
    key: "rehab_budget",
    name: "Rehab Budget",
    sortable: true,
    width: "140px",
    minWidth: "120px",
    isSearchable: false,
    isNumberField: true,
    formatter: (value) => {
      if (value === null || value === undefined) return "$0";
      return `$${Number(value).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue =
        value === null || value === undefined
          ? "$0"
          : `$${Number(value).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
      return React.createElement("div", { className: "TableTextClass" }, displayValue);
    },
    filterApiParams: {
      number: {
        from: "rehab_budget_filter_from",
        to: "rehab_budget_filter_to",
      },
    },
  },

  arv: {
    key: "after_repair_value",
    name: "ARV",
    sortable: true,
    width: "120px",
    minWidth: "100px",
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
    },
    filterApiParams: {
      number: {
        from: 'after_repair_value_filter_from',
        to: 'after_repair_value_filter_to'
      }
    }
  },

  mortgage: {
    key: "mortgage_amount",
    // Displayed as "Loan Amount": this is the loan principal, distinct
    // from the recurring "Monthly Mortgage Payment". The DB column keeps its name.
    name: "Loan Amount",
    sortable: true,
    width: "150px",
    minWidth: "150px",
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
    },
    filterApiParams: {
      number: {
        from: 'mortgage_amount_filter_from',
        to: 'mortgage_amount_filter_to'
      }
    }
  },

  monthlyMortgagePayment: {
    key: "monthly_mortgage_payment",
    name: "Monthly mortgage",
    sortable: true,
    width: "150px",
    minWidth: "150px",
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
    },
    filterApiParams: {
      number: {
        from: 'monthly_mortgage_payment_filter_from',
        to: 'monthly_mortgage_payment_filter_to'
      }
    }
  },

  investorTotalEquity: {
    key: "investor_capital",
    name: "Investor Total Equity",
    sortable: true,
    width: "200px",
    minWidth: "200px",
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
    },
    filterApiParams: {
      number: {
        from: 'investor_capital_filter_from',
        to: 'investor_capital_filter_to'
      }
    }
  },

  leveragePercentage: {
    key: "leverage_percentage",
    name: "Leverage %",
    sortable: true,
    width: "150px",
    minWidth: "150px",
    isSearchable: false,
    isNumberField: true,
    formatter: (value) => {
      if (value === null || value === undefined) return '0%';
      return `${(Number(value) * 100).toFixed(1)}%`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      const displayValue = value === null || value === undefined 
        ? '0%' 
        : `${(Number(value) * 100).toFixed(1)}%`;
      // "Leverage" is easily misread as the loan alone.
      // It is not just the loan, so the definition rides along on hover.
      return React.createElement('div', {
        className: 'TableTextClass',
        title: LEVERAGE_HINT,
      }, displayValue);
    },
    filterApiParams: {
      number: {
        from: 'leverage_percentage_filter_from',
        to: 'leverage_percentage_filter_to'
      }
    }
  },

  /**
   * Filed under Closed Properties but the closeout flow never ran, so the property is
   * sold on the board while its investors still hold live allocations. Server-computed
   * (`projectNeedsCloseout`); shown here so the Grouped/table view surfaces it too, not
   * just the Kanban card.
   */
  needsCloseout: {
    key: "needs_closeout",
    name: "Closeout",
    sortable: true,
    width: "150px",
    minWidth: "140px",
    isSearchable: false,
    // Called with two different kinds of value: the row's boolean, and the facet option's
    // label. Pass strings straight through — treating a label as a boolean made both
    // options truthy and the filter box showed "Needs closeout" twice.
    formatter: (value) => {
      if (typeof value === 'string') return value;
      return value ? CLOSEOUT_NEEDED_LABEL : CLOSEOUT_CLEAR_LABEL;
    },
    uniqueValues: { key: "needs_closeout_unique_values" },
    filterApiParams: {
      text: 'needs_closeout',
      isArray: true,
      valueField: 'item',
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) {
        return React.createElement('span', { className: 'TableTextClass text-muted-foreground' }, '—');
      }
      return React.createElement(
        'span',
        {
          className:
            'TableTextClass inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300',
          title:
            'Filed under Closed Properties but its investors still have active allocations. Run Close Project to distribute or reallocate their capital.',
        },
        'Needs closeout',
      );
    },
  },

  status: {
    key: "status",
    name: "Status",
    sortable: true,
    width: "150px",
    minWidth: "130px",
    isSearchable: false,
    isDropdown: true,
    cellRenderer: (value): React.ReactElement | null => {
      return React.createElement(StatusBadge, { status: value });
    },

    uniqueValues: { key: "status_unique_values", formatter: (v) => capitalizeAllFirstLetters(String(v)) },
    filterApiParams: {
      text: 'status',
      isArray: true,
      valueField: 'item'
    }
  },

  titleCompany: {
    key: "titleCompany",
    name: "Title Company",
    sortable: true,
    width: "180px",
    minWidth: "150px",
    isSearchable: true,
    formatter: (value) => {
      if (typeof value === 'object' && value?.label) return String(value.label);
      if (!value) return 'N/A';
      return String(value);
    },
    cellRenderer: (value): React.ReactElement | null => renderValueAsBadge(value)
  },

  closingDate: {
    key: "purchase_closing_date",
    name: "Closing Date",
    sortable: true,
    width: "140px",
    minWidth: "120px",
    isSearchable: false,
    isDateField: true,
    formatter: (value) => {
      if (!value) return 'N/A';
      // Format date from YYYY-MM-DD to MM/DD/YYYY
      const date = new Date(value);
      if (isNaN(date.getTime())) return 'N/A';
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const year = date.getFullYear();
      return `${month}/${day}/${year}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) {
        return React.createElement('span', {
          className: 'TableTextClass italic'
        }, 'N/A');
      }
      const date = new Date(value);
      if (isNaN(date.getTime())) {
        return React.createElement('span', {
          className: 'TableTextClass italic'
        }, 'N/A');
      }
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const year = date.getFullYear();
      const displayValue = `${month}/${day}/${year}`;
      return React.createElement('div', {
        className: 'TableTextClass'
      }, displayValue);
    }
  },

  saleDate: {
    key: "sale_date",
    name: "Sale Date",
    sortable: true,
    width: "140px",
    minWidth: "120px",
    isSearchable: false,
    isDateField: true,
    formatter: (value) => {
      if (!value) return 'N/A';
      const date = new Date(value);
      if (isNaN(date.getTime())) return 'N/A';
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const year = date.getFullYear();
      return `${month}/${day}/${year}`;
    },
    cellRenderer: (value): React.ReactElement | null => {
      if (!value) {
        return React.createElement('span', {
          className: 'TableTextClass italic'
        }, 'N/A');
      }
      const date = new Date(value);
      if (isNaN(date.getTime())) {
        return React.createElement('span', {
          className: 'TableTextClass italic'
        }, 'N/A');
      }
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const year = date.getFullYear();
      const displayValue = `${month}/${day}/${year}`;
      return React.createElement('div', {
        className: 'TableTextClass'
      }, displayValue);
    }
  }
};

////////////////////////////////////
// Column Arrays: Reference columns by name from allColumns
////////////////////////////////////

/**
 * Helper function to create column arrays from allColumns
 */
function createColumnArray(keys: string[]): TableColumn<ProjectBoardTableItem>[] {
  return keys.map(key => allColumns[key]).filter(Boolean) as TableColumn<ProjectBoardTableItem>[];
}

/**
 * Columns to display in the table
 * Order determines display order
 */
export const tableColumns = createColumnArray([
  'address',
  'owner',
  'lender',
  'titleCompany',
  'closingDate',
  'saleDate',
  'purchasePrice',
  'rehabBudget',
  'arv',
  'mortgage',
  'monthlyMortgagePayment',
  'investorTotalEquity',
  'leveragePercentage',
  'needsCloseout',
  'status'
]);

/**
 * Columns to display in the header (same as table columns for now)
 */
export const headerColumns = createColumnArray([
  'address',
  'owner',
  'lender',
  'titleCompany',
  'closingDate',
  'saleDate',
  'purchasePrice',
  'rehabBudget',
  'arv',
  'mortgage',
  'monthlyMortgagePayment',
  'investorTotalEquity',
  'leveragePercentage',
  'needsCloseout',
  'status'
]);

////////////////////////////////////
// Filter Configuration
////////////////////////////////////

/**
 * Filter configuration object for FilteringWrapper component
 */
export const filterConfig = {
  // Sorting configuration
  initialSortKey: "address" as const,
  
  // Filter dropdown configuration
  autoApplyDropdown: false,
  showBadgesDropdown: true,
  rangeOpen: false,
  
  // Search configuration
  searchPlaceholder: "Search projects by address, owner, lender, title company...",
  searchHighlightStyle: "bg-tertiary text-background font-medium px-0 rounded",
  hideTopLevelFilterSorting: true,
  hideTopLevelFiltering: true,
  /** Global search sends "search" param to API and refetches; when false, global search filters current page client-side only. */
  globalSearchServerSide: true,
  
  // Header configuration
  headerColumns: headerColumns,
  
  // Filter controls configuration
  showPill: true,
  showIndependentDateFilter: false,
  
  // Pagination configuration
  initialPaginationMode: true,
  itemsPerPage: 1000,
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
  emptyMessage: "No projects available",
  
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
