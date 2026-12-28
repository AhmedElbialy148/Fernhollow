---
name: table-flow
description: Documents the full table architecture for reimplementation: table-config drives pill/header filters and sort; FilteringWrapper and VirtualizedTableComponent handle server vs client pagination; API response shape and backend pattern (with-facets route + get-projects-with-facets SQL) for facet filtering. Use when working on project board filters, table-config, facet APIs, server-paginated tables, or reimplementing the table flow in another project.
---

# Table Flow: Project Board Filters, Sort, and API

## Overview

This skill documents the **full stack** of the table architecture so it can be reimplemented in another project: frontend (table config, FilteringWrapper, VirtualizedTableComponent, server pagination) and backend (API route contract, response shape, and SQL function pattern for facets). Reference implementations: **frontend** – `features/portfolio-project-board`, `features/filtering-wrapper-multi-display`; **API** – `app/api/projects/with-facets/route.ts`; **SQL** – `prisma/functions/get-projects-with-facets.sql`.

The projects table uses a single **table config** (`features/portfolio-project-board/config/table-config.ts`) to drive:

1. **Pill filters** – column list + per-column UI (search bar, date range, number range, or multi-select list)
2. **Table header** – sort buttons and per-column filter dropdowns
3. **API** – all pill/header filter choices and header sort are sent to the API; the API returns data + **facets** (unique value counts) used by the pill/header filter options.

**Global search bar** (in the pill row): when `filterConfig.globalSearchServerSide` is **true**, the parent owns the search term and sends it as the **`search`** query param to the API (debounced); when **false** (default), it filters the current page client-side only.

### Client-side vs server-side: the `serverPagination` option

**FilteringWrapper** behaves in two modes depending on whether the parent passes **serverPagination**:

| Mode | How to tell | Behavior |
|------|-------------|----------|
| **Server-side** | Parent passes `serverPagination={{ total, page, limit, onPageChange }}` (e.g. project board, monthly distributions) | Data is one page from the API. FilteringWrapper does **not** filter, sort, or paginate `data` in memory; it displays it as-is. Sort and filter changes trigger `onSortChange` / `onFilterApply` so the parent refetches. Pagination uses `onPageChange`; **current page** and **total pages** come from the server (`page`, `total`, `limit`). Optionally the parent also passes `serverSearchTerm` / `onServerSearchChange` / `serverSearchTotal` when `globalSearchServerSide` is true. |
| **Client-side** | Parent does **not** pass `serverPagination` | FilteringWrapper filters and sorts the full `data` prop in memory and may paginate client-side. Global search filters the current (client-side) result set. |

So the **serverPagination** prop is the signal that filtering, sorting, and pagination are driven by the API; without it, everything is client-side over the provided `data`.

### Virtualized table server pagination (implementation)

When **serverPagination** is set, FilteringWrapper passes the following into **VirtualizedTableComponent** so the table correctly reflects API-driven pagination:

| FilteringWrapper passes | Source | VirtualizedTableComponent behavior |
|-------------------------|--------|-------------------------------------|
| `currentPage` | `serverPagination.page` (not the internal hook’s page) | Highlights the correct page in pagination UI. |
| `handlePageChange` | `serverPagination.onPageChange` | Page buttons call parent’s handler → parent updates `page` and refetches. |
| `totalItemCount` | `serverPagination.total` | Used as total count; **displayData is not sliced** (data is already one page). |
| `itemsPerPageOverride` | `serverPagination.limit` | Used instead of `filterConfig.itemsPerPage` for **total pages** and for the “Showing X–Y of Z” range when `totalItemCount` is set. |

Without `itemsPerPageOverride`, the table would use `filterConfig.itemsPerPage` (e.g. 10) for total pages and range text even when the API uses a different `limit` (e.g. 50), so page count and “Showing X–Y of Z” would be wrong. The parent page component owns `page`, `total`, and `limit`; it refetches on `onPageChange(newPage)` and passes the new `page` and response `data`/`total` back down.

---

## Flow Summary

```
Table config (allColumns, filterConfig, tableConfig)
    → Index (page component)
        owns state: data, filters, sort, page, total, filterUniqueValues, searchTerm
        defines: loadProjects, handleFilterApply, handleSortChange, handleServerSearchChange
    → ProjectBoardContent (or page-specific content, e.g. MonthlyDistributionsContent)
        builds: viewToggleConfig, kanbanConfig, subheadingsConfig (if needed)
        forwards server props to FilteringWrapper
    → FilteringWrapper (columns, filterConfig, filterUniqueValues, onFilterApply, onSortChange, serverPagination)
        → Pill: column list + TableFilterList per column (search / date range / number range / multi-select)
        → Header: sort buttons + per-column filter dropdown (same TableFilterList logic)
        → VirtualizedTableComponent: when serverPagination set, receives currentPage=serverPagination.page,
          totalItemCount=serverPagination.total, handlePageChange=serverPagination.onPageChange,
          itemsPerPageOverride=serverPagination.limit (so total pages and "Showing X–Y of Z" match API)
    → User applies filter/sort or changes page
        → onFilterApply(key, items, type, columnConfig) → convertFilterToApiParams → API params
        → onSortChange(sortSpec) → API sort param
        → onPageChange(page) → parent setState(page) → refetch with new page
    → Index calls API (e.g. getAllWithFacets({ ...filters, sort, page, limit }) or distributions?page=&limit=)
    → API returns { data, total, uniqueValues?, summary? }
    → uniqueValues (facets) → filterUniqueValues → pill/header use them for options and (available/total) badges
```

**Note on server mode bypass**: In server mode (`serverPagination` provided), FilteringWrapper's internal hooks (`useTableFiltering`, `useTableSorting`) still run but their output is bypassed at render time:

```ts
const displayData = serverPagination ? data : sortedData;
const displayFilteredData = serverPagination ? data : filteredData;
```

This means the hooks do unnecessary work in server mode (a known enhancement opportunity).

---

## Column Options That Affect Filters and API

Defined on each column in `allColumns` in `table-config.ts`. Key options:

| Option | Effect on pill/header | Effect on API |
|--------|------------------------|---------------|
| **sortable** | Header shows sort (up/down) for this column | Sort spec uses column `key` (e.g. `address:asc`). Backend must accept that key or page must map it. |
| **isSearchable** | Column included in **global** search (client-side filtering of current page only). Does not change pill/header per-column UI. | None for global search. |
| **isSearchFilter** | In pill/header, this column shows a **search input** (single text) instead of a dropdown list. | When user applies, `onFilterApply` is called with `type: 'text'`. Use `filterApiParams.text` (e.g. `address_search`) for the param name; typically single value, not array. |
| **isDateField** | In pill/header, this column shows **from/to date** inputs (DateRangeInput). | `onFilterApply` with `type: 'date'`. Params from `filterApiParams.date` or default `{columnKey}_filter_start` / `{columnKey}_filter_end`. |
| **isNumberField** | In pill/header, this column shows **min/max number** inputs (NumberRangeInput). | `onFilterApply` with `type: 'number'`. Params from `filterApiParams.number` or default `{columnKey}_filter_from` / `{columnKey}_filter_to`. |
| **uniqueValues** | Pill/header get options from **main fetch** facets: `filterUniqueValues[uniqueValues.key]` (e.g. `company_unique_values`, `status_unique_values`). No `getDropdownItems` when facets exist. | Facets come from API response `uniqueValues`. Keys must match `uniqueValues.key` on columns. |
| **getDropdownItems** | Used when column has no `uniqueValues` or facets not yet loaded. Fetches options from another API (e.g. orgs for lender). | Only supplies dropdown options; applied filter still goes through `onFilterApply` and `filterApiParams`. |
| **filterApiParams** | Custom API parameter names for this column’s filter. | **text**: param for text/search (e.g. `address_search`, `status`, `company_ids`). **number**: `{ from, to }`. **date**: `{ start, end }`. **isArray**: if true, send array (e.g. `company_ids`). **valueField**: `'id'` or `'item'` for multi-select (which value to send). |
| **filterable** | If `false`, header does not show a filter control for this column. | N/A |

If `filterApiParams` is omitted, the page uses `lib/utils` defaults: `getStringFilterParam(key)`, `getNumberFilterParams(key)`, `getDateFilterParams(key)` (with special cases, e.g. `purchase_closing_date` → `purchase_date_filter_start`/`end`).

---

## Pill vs Header Filters

- **Pill**: `PillFilter` (pill-filters-wrapper) renders a column list and, per column, `TableFilterList` with the same props (`isSearchFilter`, `isDateField`, `isNumberField`, `getDropdownItems`, `dropdownItemsFromParent`, `columnConfig`, `onFilterApply`).
- **Header**: `FilteringTableHeader` renders each column with a sort button and a filter dropdown that also uses `TableFilterList` (via `VirtualizedTableFilter`), with the same column config and `onFilterApply`.
- Both use **the same** `activeFilters` and **the same** `onFilterApply` callback. Applying a filter in the pill or in the header updates the same state and sends the same API params.

---

## How Filter Apply Becomes API Params

1. User applies in pill or header → `onFilterApply(columnKey, items, type, columnConfig)`.
2. Page (e.g. index) calls `convertFilterToApiParams(columnKey, items, type, columnConfig)` from `lib/utils`.
3. **Text**: `filterApiParams.text` or `{key}_search`; if `isArray`, param value is `items`, else `items[0]`.
4. **Number**: `filterApiParams.number.from`/`to` or `{key}_filter_from`/`_to`; values from `items[0]` and `items[1]`.
5. **Date**: `filterApiParams.date.start`/`end` or defaults; values from `items[0]`/`items[1]` (converted to ISO).
6. For multi-select text, `valueField` controls whether IDs or labels are sent (from `filterOptions` in TableFilterList).
7. Page merges result into `filters` state, removes previous params for this column, then calls `loadProjects({ filters, page: 1 })` (and for sort, `onSortChange` triggers refetch with new `sort`).

---

## Facet Filtering and API Response Shape

**Facet plan**: `features/portfolio-project-board/facet-filtering-plan.md`. Facets are “unique values” with **available** (count with all other filters, excluding this facet) and **total** counts.

**Required API response** (e.g. from `getAllWithFacets` or `/api/projects/with-facets`):

- **data**: array of rows (projects).
- **total**: total count (for pagination).
- **uniqueValues**: map of facet key → array of `{ id, title, available, total }`. Keys must match column `uniqueValues.key` (e.g. `company_unique_values`, `lender_unique_values`, `status_unique_values`).

**Frontend types**: `FilterUniqueValuesMap` = `Record<string, UniqueValueItem[]>`, `UniqueValueItem` = `{ id, title, available, total }`.

**How filter options use facets**:

- `getDropdownSourceForColumn(column, filterUniqueValues)` in `column-filter-helpers.ts`: if column has `uniqueValues` and `filterUniqueValues` is set, options come from `filterUniqueValues[uniqueValues.key]`, mapped to `{ id, item, available, total }` (with optional `formatter`). Otherwise fallback to `getDropdownItems`.
- `TableFilterList` shows options and badges as `(available/total)`. Options with `available === 0` can be greyed out but remain clickable (e.g. to deselect).

---

## API and backend architecture (reimplementation reference)

The table depends on a **facets API** that returns paginated data plus **unique value facets** (counts per filter option, with "available" vs "total"). This section documents the implementation pattern so another project can reimplement it. Reference implementation: `app/api/projects/with-facets/route.ts` and `prisma/functions/get-projects-with-facets.sql`.

### 1. API route contract

**Endpoint**: GET with query params; returns JSON (or CSV when `export_as=csv`).

**Query params the frontend sends** (names come from `filterApiParams` and `convertFilterToApiParams`):

| Purpose | Example param names | Type |
|--------|----------------------|------|
| Pagination | `page`, `limit` | number |
| Sort | `sort` | compound string e.g. `"address:asc,mortgage:desc"` |
| Global search | `search` | string |
| Per-column text/search | `address_search`, `company_ids`, `lender_ids`, `status` | string or comma-separated |
| Number range | `*_filter_from`, `*_filter_to` (e.g. `after_repair_value_filter_from`) | number |
| Date range | `*_filter_start`, `*_filter_end` (e.g. `purchase_closing_date_filter_start`) | YYYY-MM-DD |

**Response shape** (required for facet tables):

```json
{
  "data": [ ],
  "total": 123,
  "uniqueValues": {
    "company_unique_values": [ { "id": "uuid", "title": "Acme", "available": 5, "total": 10 } ],
    "lender_unique_values": [ ],
    "status_unique_values": [ ]
  },
  "page": 1,
  "limit": 10,
  "totalPages": 13
}
```

Optional: `summary` (e.g. `{ total_arv, total_equity, total_investor_capital }`) for dashboard cards. Facet keys in `uniqueValues` must match column `uniqueValues.key` in table-config.

### 2. API route implementation (`app/api/projects/with-facets/route.ts`)

- **Auth**: Resolve user (e.g. `getUserData`), compute visibility (e.g. `isInternal`, `userOrgIds`). Pass these into the backend so only visible rows are counted and returned.
- **Parse query**:
  - `page`, `limit` → `offset = (page - 1) * limit`.
  - `sort` → split by `,`, then each part `col:dir` → array of `{ column, direction }` (e.g. `[{ column: "address", direction: "asc" }]`). Backend must whitelist column names to SQL/safe identifiers.
  - Multi-value filters: e.g. `company_ids` → `searchParams.get("company_ids")?.split(',').filter(Boolean)` or UUID array.
  - Number/date ranges: read `*_filter_from`/`_to` or `*_filter_start`/`_end`, pass as min/max or start/end.
- **Call backend**: Single RPC (e.g. Supabase `supabase.rpc('get_projects_with_facets', { ... })`) with all filter params, `p_limit`, `p_offset`, `p_sort_specs`, `p_facet_columns` (e.g. `['company','lender','status']`), and visibility params (`p_user_org_ids`, `p_is_internal`).
- **Normalize response**: Backend may return extra helper keys (e.g. `f_*`, `*_json`). Strip them before sending to frontend so `data` matches the table row type.
- **Return**: `NextResponse.json({ data, total, uniqueValues, summary?, page, limit, totalPages })`.

### 3. SQL function architecture (`prisma/functions/get-projects-with-facets.sql`)

The reference implementation uses a **single PostgreSQL function** that returns one JSONB object `{ data, total, uniqueValues, summary }`. Use **temp tables** so filtering and facets share the same base set and visibility logic.

**Step 1 – Sort spec to ORDER BY**

- Input: `p_sort_specs` JSONB array of `{ "column": "key", "direction": "asc"|"desc" }`.
- Whitelist column keys to actual expressions (e.g. `address` → `address`, `owner` → `(company_json->>'name')`, `after_repair_value` → `after_repair_value`). Build a single `ORDER BY expr1 dir1 NULLS LAST, expr2 dir2 NULLS LAST` string. Default e.g. `created_at DESC NULLS LAST`.

**Step 2 – Base table with metrics and visibility**

- Create temp table `base_projects_with_metrics`:
  - Select from main table(s) with JOINs for related entities (e.g. company, lender org, title company). Use `jsonb_build_object('id', id, 'name', name)` for JSON relation columns so you can sort/filter by name and still have id for facets.
  - Add computed metrics in the same CTE/temp (e.g. `total_cost`, `investor_capital`, `equity`, `leverage_percentage`) using LATERAL or subqueries if needed.
  - **WHERE**: apply visibility only (e.g. `p_is_internal OR ... user org in lender/realtor/contractor/allocations`). No filter params yet.

**Step 3 – Row-level filter flags**

- Create temp table `row_filter_flags` from `base_projects_with_metrics`:
  - For each filter param, add a boolean column: `f_global_search`, `f_address_search`, `f_company`, `f_lender`, `f_status`, `f_investor_capital`, `f_equity`, ... (range and date flags).
  - Each flag is `(param IS NULL OR row matches)`. E.g. `f_company := (p_company_ids IS NULL OR company_id = ANY(p_company_ids))`; for ranges `(p_arv_min IS NULL OR after_repair_value >= p_arv_min) AND (p_arv_max IS NULL OR ...)`.
  - This keeps every row but marks which filters it passes; facets will use these flags to compute "available" per option.

**Step 4 – Filtered set**

- Create temp table `temp_filtered_projects` from `row_filter_flags` WHERE all `f_*` are true. This is the set used for the main list, total count, and summary.

**Step 5 – Total and summary**

- `v_total := COUNT(*) FROM temp_filtered_projects`.
- `v_summary := jsonb_build_object(...)` from aggregates on `temp_filtered_projects` (e.g. SUM of key metrics).

**Step 6 – Paginated data**

- Run a single ordered query over `temp_filtered_projects` with the dynamic ORDER BY, `LIMIT p_limit OFFSET p_offset`. Aggregate result as JSONB (e.g. `jsonb_agg(sub)`). Expose relation JSONs as the shape the API expects (e.g. `company_json as company`).

**Step 7 – Independent facets**

- **Independent facet logic**: For each facet column in `p_facet_columns`, compute counts from `row_filter_flags` (not the filtered set):
  - **total** for an option = count of rows with that option value (no filter on that facet).
  - **available** for an option = count of rows with that option value **and** all other filters true (e.g. for company facet: `COUNT(*) FILTER (WHERE f_lender AND f_status AND f_global_search AND ... AND f_purchase_closing_date)`). So "available" = "if user selects this option, how many rows would match?"
- Return one key per facet in `uniqueValues`, e.g. `company_unique_values`, `lender_unique_values`, `status_unique_values`, each an array of `{ id, title, available, total }`. Use the same facet key names as the frontend column `uniqueValues.key`.

**Step 8 – Return**

- `RETURN jsonb_build_object('data', v_results, 'total', v_total, 'uniqueValues', v_facets, 'summary', v_summary);`

**Important**: Visibility is applied once in the base table. All filter flags and facet counts are computed from the same `row_filter_flags` so facet "available" counts are consistent with the applied filters. Sort is applied only when selecting the paginated data (step 6).

---

## Sort Flow

- Header sort uses column **key** (e.g. `address`, `after_repair_value`). `useTableSorting` builds spec `key:asc` or `key:desc` (or `undefined` when direction is "none").
- Page passes `onSortChange(sortSpec)` to FilteringWrapper; when user clicks sort, `onSortChange` is called and the page refetches with `sort: sortSpec` (and typically `page: 1`).
- Backend must accept the same column keys in the `sort` query param, or the page must map column key → API sort key before calling the API.

---

## FilterConfig and TableConfig (High Level)

- **filterConfig**: `headerColumns`, `initialSortKey`, `showPill`, `autoApplyDropdown`, `showBadgesDropdown`, `searchPlaceholder`, **globalSearchServerSide**, etc. **globalSearchServerSide**: when true, parent passes `serverSearchTerm` / `onServerSearchChange` / `serverSearchTotal` to FilteringWrapper and includes `search` in API params; global search is then server-side. When false, global search filters current page client-side only.
- **tableConfig**: `rowHeight`, `loading`, `emptyMessage`, etc. Does not drive filter/sort API behavior.

---

## Quick Reference: Add a New Filterable Column

1. Add column in `allColumns` with `key`, `name`, `sortable`/`filterable` as needed.
2. For **search bar**: `isSearchFilter: true`, `filterApiParams: { text: 'api_param_name', isArray: false }`.
3. For **date range**: `isDateField: true`, optionally `filterApiParams: { date: { start, end } }`.
4. For **number range**: `isNumberField: true`, optionally `filterApiParams: { number: { from, to } }`.
5. For **multi-select from facets**: `uniqueValues: { key: 'facet_key_in_api_response' }`, `filterApiParams: { text: 'api_param', isArray: true, valueField: 'id' | 'item' }`. Ensure API returns `uniqueValues.facet_key_in_api_response` as `{ id, title, available, total }[]`.
6. For **multi-select from another API**: `getDropdownItems` returning `{ item, id?, count? }[]` and same `filterApiParams` as above.
7. Add column key to `tableColumns` and `headerColumns` in table-config.
8. Implement or extend backend to accept the new filter/sort params and, for facets, return the new facet key in `uniqueValues`.

For full API param names and types, see [reference.md](reference.md).

---

## Quick Reference: Server-paginated table (e.g. monthly distributions)

When the table data comes from an API that supports `page` and `limit` (and returns `total`), wire it like this:

1. **Index (page) component** owns: `data`, `total`, `page`, and a fetch that accepts `page` and `limit` (e.g. `loadDistributions(month, pageNum)`).
2. Pass **serverPagination** into the content/FilteringWrapper:
   - `total`: from API response.
   - `page`: current page state.
   - `limit`: page size (e.g. 50); same value sent to the API as `limit`.
   - `onPageChange`: e.g. `(newPage) => setPage(newPage)` (same effect refetches via `useEffect` when `page` changes).
3. **filterConfig**: set `initialPaginationMode: true` and `itemsPerPage` to the same as `limit` if you want the “Use pagination” toggle to match; when serverPagination is set, the table uses `serverPagination.limit` for total pages and “Showing X–Y of Z” via `itemsPerPageOverride`.
4. No need to pass `currentPage` or `itemsPerPageOverride` yourself; FilteringWrapper derives them from `serverPagination.page` and `serverPagination.limit` when passing props to VirtualizedTableComponent.

---

## Resolved Issues (previously identified, now fixed)

1. **Stale closure in `handleServerSearchChange`** – Fixed via `loadProjectsRef` pattern. The ref always points to the latest `loadProjects` function, so debounced callbacks use current `filters`/`sort` state.
2. **Dead `isMounted` pattern** – Removed from `loadProjects`. Uses `finally` block for `setIsLoading(false)` instead.
3. **Side effect in `setFilters` updater** – `handleFilterApply` now computes `newFilters` from current state, then calls `setFilters`, `setPage`, `loadProjects` sequentially (no side effects inside the updater).
4. **Redundant `globalSearchServerSide` guards** – Removed from `projectboard-content.tsx`. Only `index.tsx` conditionally passes `undefined`; `ProjectBoardContent` passes through directly.
5. **Prop drilling / readability** – `ProjectBoardContent` props extracted into a named `ProjectBoardContentProps` interface (was a single inline type annotation).
6. **`onFilterApply` type mismatch** – Fixed in `ProjectBoardContentProps` to include the 4th `columnConfig` parameter matching `FilteringWrapper`'s call signature.
7. **Wasteful hook execution in server mode** – Documented with a comment in `FilteringWrapper`. The hooks (`useTableFiltering`, `useTableSorting`) still run (React hooks cannot be conditional) but their output is bypassed. Their state (`filters`, `sortConfig`) is still used by the pill/header UI.
8. **Server pagination not wired to virtualized table** – FilteringWrapper now passes `currentPage={serverPagination.page}` (not the internal hook’s page), and VirtualizedTableComponent accepts `itemsPerPageOverride`; when set with `totalItemCount`, it uses that for `effectiveTotalPages` and the “Showing X–Y of Z” line so page count and range match the API’s `limit`.
