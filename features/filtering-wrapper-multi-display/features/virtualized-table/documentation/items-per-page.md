# Items-per-page options (virtualized table)

Step-by-step plan for the **controlled** items-per-page feature: parent owns `itemsPerPage` state, optional `itemsPerPageOptions` + `onItemsPerPageChange` in `FilterConfig`, reset to page 1 when size changes, and optional persistence (e.g. localStorage).

---

## 1. Types (`FilterConfig`)

**File:** `features/filtering-wrapper-multi-display/types/filter-config.ts`

- Add **`itemsPerPageOptions?: number[]`** — when non-empty and used with pagination, the footer can show a selector.
- Add **`onItemsPerPageChange?: (size: number) => void`** — parent updates state (and may persist).

Keep **`itemsPerPage: number`** as the single active page size passed from the parent.

---

## 2. Reset current page when `itemsPerPage` changes

**File:** `features/virtualized-table/hooks/pagination/use-table-pagination.ts`

- In **`useTablePagination`**, add a `useEffect` that depends on **`itemsPerPage`**.
- On **first mount**, do **not** reset (use a ref flag so initial render is unchanged).
- On **subsequent** `itemsPerPage` changes: **`setCurrentPage(1)`** and **`listRef.current?.scrollTo(0)`** so the user lands on the first page after changing size.

---

## 3. Footer UI (virtualized table)

**File:** `features/virtualized-table/virtualized-table-container.tsx`

- Read **`itemsPerPageOptions`** and **`onItemsPerPageChange`** from **`filterConfig`**.
- Show the selector only when **`usePagination`** is true, **`itemsPerPageOptions?.length > 0`**, and **`onItemsPerPageChange`** is a function.
- Render the control **beside** the existing “Showing X–Y of Z” text (same footer row; responsive flex layout).

**File:** `features/virtualized-table/components/items-per-page-selector.tsx`

- Small presentational component: props **`value`**, **`options`**, **`onChange`**, optional **`disabled`** (e.g. while table loading).

---

## 4. `FilteringWrapper` wiring

**File:** `features/filtering-wrapper-multi-display/filtering-wrapper.tsx`

- Continue passing **`filterConfig`** through to **`VirtualizedTableComponent`** unchanged.
- Ensure **`itemsPerPage`** from `filterConfig` is still passed into **`useTablePagination`** so totals and slicing stay in sync (no duplicate state in the wrapper).

---

## 5. Consumer (example: investors)

**Files:**

- `features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page.ts` — **`usePersistedItemsPerPage`**: colocated **`readStoredItemsPerPage` / `writeStoredItemsPerPage`** utils + state, client hydration, stable **`onItemsPerPageChange`**. Storage key **`items-per-page`** (override via **`storageKey`**).
- `features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page.ts` — export **`ITEMS_PER_PAGE_OPTIONS`** (`[25, 50, 100, 1000]`); portfolio investors re-exports as **`INVESTOR_ITEMS_PER_PAGE_OPTIONS`** in `table-config` when needed.
- Financial reports (**monthly distributions**, **note expirations**, **newsletter tracker**) use the same hook + merged `filterConfig` pattern as investors.
- `features/portfolio-investors/index.tsx` — call **`usePersistedItemsPerPage({ options: INVESTOR_ITEMS_PER_PAGE_OPTIONS })`**; pass **`itemsPerPage`** and **`onItemsPerPageChange`** into content.
- `features/portfolio-investors/investors-content.tsx` — merge base **`filterConfig`** with **`itemsPerPage`**, **`itemsPerPageOptions`**, **`onItemsPerPageChange`**.

**Persistence flow (inside `usePersistedItemsPerPage`):**

1. Initial state: **`fallback`** (defaults to **`options[0]`**).
2. After mount: read **`localStorage`**, validate against **`options`**, then update state.
3. On user change: update state and **`localStorage.setItem`** (try/catch for private mode / quota).

---

## 6. Behaviour summary

| Concern | Behaviour |
|--------|------------|
| Who owns page size | Parent — **`itemsPerPage`** + **`onItemsPerPageChange`**. |
| When selector shows | Pagination on, options non-empty, callback provided. |
| After size change | **`useTablePagination`** resets to page **1** (after first mount). |
| Server pagination | If **`serverPagination`** is used elsewhere, page size changes must align with API contract separately. |

---

## 7. Quick test checklist

- [ ] Footer shows “Per page” buttons when options + callback are set.
- [ ] Changing size updates row count and “Showing …” range.
- [ ] Current page resets to **1** after changing size (when not on first mount only for the hook’s reset effect).
- [ ] Reload restores size from **`items-per-page`** when valid.
- [ ] Invalid or missing storage falls back to default option.
