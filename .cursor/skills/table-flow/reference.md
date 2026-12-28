# Table Flow – Reference

## API: Projects with facets

- **Endpoint**: `GET /api/projects/with-facets` (hook: `useProjects().getAllWithFacets(params)`).
- **Query params** (merged from filters + sort + pagination):
  - `page`, `limit`
  - `search`: optional; global search term when `filterConfig.globalSearchServerSide` is true (API expects param name `search`).
  - `sort`: optional, format `columnKey:asc` or `columnKey:desc` (e.g. `address:asc`, `after_repair_value:desc`).
  - Text/search: `address_search`, `company_ids` (array), `lender_ids` (array), `status` (array), etc., per column `filterApiParams.text` and `isArray`/`valueField`.
  - Number ranges: `after_repair_value_filter_from`/`_to`, `mortgage_amount_filter_from`/`_to`, etc., per column `filterApiParams.number` or defaults.
  - Date ranges: `purchase_date_filter_start`/`_end`, etc., per column `filterApiParams.date` or `getDateFilterParams(key)` (e.g. `purchase_closing_date` → `purchase_date_filter_start`/`_end`).

**Response shape**:

```ts
{
  data: Project[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  uniqueValues?: Record<string, UniqueValueItem[]>;  // Facets for pill/header options
  summary?: { total_arv, total_equity, total_investor_capital };
}
```

**UniqueValueItem**: `{ id: string; title: string; available: number; total: number }`. Frontend maps to `{ id, item, available, total }` for dropdowns; `item` is display label (optional `uniqueValues.formatter` on column).

---

## Default API param naming (when filterApiParams omitted)

From `lib/utils`:

- **String**: `getStringFilterParam(key)` → `{key}_search`.
- **Number**: `getNumberFilterParams(key)` → `{key}_filter_from`, `{key}_filter_to`.
- **Date**: `getDateFilterParams(key)` → for `purchase_closing_date` use `purchase_date_filter_start`/`_end`; else `{key}_filter_start`/`_end`.

Column **key** is the property used in table config (e.g. `after_repair_value`, `purchase_closing_date`). Backend must accept these names or config must set `filterApiParams` to match the API.

---

## Column key vs data property

- Table config uses **key** for sort and for looking up `activeFilters[key]` and column definition. Often `key` matches the API/backend field (e.g. `after_repair_value`, `purchase_closing_date`).
- Display name is **name**. Sort spec sent to API uses **key**; backend must understand that key (or the page must map key → API sort field).

---

## Facet keys and backend

Facet keys in `uniqueValues` (e.g. `company_unique_values`, `lender_unique_values`, `status_unique_values`) must match:

1. Column config: `uniqueValues: { key: "company_unique_values" }`.
2. API response: `uniqueValues.company_unique_values = [{ id, title, available, total }, ...]`.

Facet counts are “drill-down”: **available** = count when all other filters are applied but this facet’s filter is excluded; **total** = count for that value ignoring other filters (or as defined by backend). SQL plan in `facet-filtering-plan.md` uses a single CTE with row-level filter flags and `COUNT(*) FILTER (WHERE ...)` per facet.

---

## Files involved

| Concern | Location |
|--------|----------|
| Column and filter config | `features/portfolio-project-board/config/table-config.ts` |
| Filter apply → API params | `lib/utils.ts` (`convertFilterToApiParams`, `getStringFilterParam`, `getNumberFilterParams`, `getDateFilterParams`) |
| Pill filter UI | `features/filtering-wrapper-multi-display/components/PillFilter/pill-filters-wrapper.tsx`, `TableFilterList.tsx` |
| Header sort + filters | `features/filtering-wrapper-multi-display/components/filtering-table-header.tsx` |
| Facet → dropdown source | `features/filtering-wrapper-multi-display/components/PillFilter/utils/column-filter-helpers.ts` (`getDropdownSourceForColumn`, `getActiveFiltersForColumn`) |
| Page data + API | `features/portfolio-project-board/index.tsx` (`loadProjects`, `handleFilterApply`, `handleSortChange`, `filterUniqueValues`) |
| Facet types | `features/filtering-wrapper-multi-display/types/filter-facets.ts` |
| Table column type | `features/filtering-wrapper-multi-display/features/virtualized-table/types/table-column.ts` |
