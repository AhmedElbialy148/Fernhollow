# dashboard Implementation Plan

## Goal

Replace the current `FilteringWrapper`-based dashboard with a URL-driven,
TanStack Query approach.  Filters (Company, Investor, Project) live in the URL,
the API returns a **pre-filtered aggregated summary**, and the content component
is purely presentational.

---

## New page: `app/(root)/dashboard/page.tsx`

## New feature folder: `features/dashboard/`

---

## Reference files

| What | Path |
|---|---|
| Client-side page example | `app/development/dashboard-guidelines/page-client/page.tsx` |
| TanStack handler | `app/development/dashboard-guidelines/page-client/tanstack/handler.ts` |
| TanStack key factory | `app/development/dashboard-guidelines/page-client/tanstack/key-factory.ts` |
| TanStack hook | `app/development/dashboard-guidelines/page-client/tanstack/use-employees.ts` |
| TanStack query-provider | `app/development/dashboard-guidelines/page-client/tanstack/query-provider.tsx` |
| Filter options API route | `app/development/dashboard-guidelines/page-client/api-example/filters/options/route.ts` |
| `getFilterOptions` util | `app/development/dashboard-guidelines/page-client/utils/api/get-filter-options.ts` |
| `FilterConfig` type | `features/filters/filtering-feature/components/filter-types.ts` |
| `FiltersHeader` component | `features/filters/components/filters-header.tsx` |
| `FiltersHeaderConfig` type | `features/filters/components/filters-header-config.ts` |
| `useUrlFilters` hook | `features/filters/filtering-feature/hooks/useUrlFilters.ts` |
| Current dashboard index | `features/dashboard/index.tsx` |
| Current dashboard content | `features/dashboard/dashboard-content.tsx` |
| Current dashboard API route | `app/api/dashboard/route.ts` |
| Current dashboard hook | `hooks/useDashboard.ts` |
| Summary data shape | `app/development/dashboard-guidelines/summary_structure.md` |

---

## Steps

### Step 0 — Install TanStack Query

`@tanstack/react-query` is not yet a project dependency.

```bash
npm install @tanstack/react-query
```

---

### Step 1 — Create filter config

**File:** `features/dashboard/config/dashboard-filter-config.ts`

Reference: `app/development/dashboard-guidelines/rental-car-filter-config.ts`

Contents:

- `dashboardFieldMap` — maps filter keys to `DashboardTableItem` fields:
  ```ts
  { company: "company", investor: "investor", project: "project" }
  ```
- `dashboardBaseFilters: FilterConfig[]` — three `multi-select` entries:
  `company`, `investor`, `project` (no options — populated at runtime).
- `dashboardFiltersHeaderConfig: FiltersHeaderConfig`:
  ```ts
  {
    filterType: "dropdown-2",
    showSearch: false,
    showColumnOptions: false,
    showIndependentDateSelect: false,
    enabledFilterKeys: ["company", "investor", "project"],
  }
  ```

Re-export `DashboardTableItem` from the existing
`features/dashboard/config/table-config.ts` (or copy the interface).

---

### Step 2 — Create TanStack Query plumbing

Reference: `app/development/dashboard-guidelines/page-client/tanstack/`

#### 2a — Query provider

**File:** `features/dashboard/tanstack/query-provider.tsx`

Copy from reference.  `staleTime: 5 * 60 * 1000`, `retry: 1`.

#### 2b — Key factory

**File:** `features/dashboard/tanstack/key-factory.ts`

```ts
export interface DashboardFilters {
  company?: string[]
  investor?: string[]
  project?: string[]
}

export const dashboardKeys = {
  all: () => ["dashboard"] as const,
  summary: (filters?: DashboardFilters) =>
    ["dashboard", "summary", filters] as const,
  filterOptions: () => ["dashboard", "filter-options"] as const,
}
```

#### 2c — Handler (fetch function)

**File:** `features/dashboard/tanstack/handler.ts`

Reference: `page-client/tanstack/handler.ts`

```ts
export async function fetchDashboardSummary(
  filters?: DashboardFilters
): Promise<DashboardSummary> {
  const params = new URLSearchParams()
  if (filters?.company?.length)  params.append("company",  filters.company.join(","))
  if (filters?.investor?.length) params.append("investor", filters.investor.join(","))
  if (filters?.project?.length)  params.append("project",  filters.project.join(","))

  const qs = params.toString()
  const res = await fetch(`/api/dashboard${qs ? `?${qs}` : ""}`)
  if (!res.ok) throw new Error("Failed to fetch dashboard summary")
  return res.json()
}
```

Import `DashboardSummary` from `hooks/useDashboard.ts` (existing type).

#### 2d — Query hook

**File:** `features/dashboard/tanstack/use-dashboard-summary.ts`

Reference: `page-client/tanstack/use-employees.ts`

```ts
export function useDashboardSummary(filters?: DashboardFilters) {
  return useQuery({
    queryKey: dashboardKeys.summary(filters),
    queryFn: () => fetchDashboardSummary(filters),
    staleTime: 5 * 60 * 1000,
  })
}
```

#### 2e — Filter options hook (derive from tableRows client-side)

**File:** `features/dashboard/tanstack/use-dashboard-filter-options.ts`

Instead of a separate API endpoint, derive options from `summary.tableRows`
which already contains `{ company, investor, project }` for every allocation.

```ts
export function useDashboardFilterOptions(
  tableRows: DashboardTableItem[] | undefined
): FilterConfig[] {
  return useMemo(() => {
    if (!tableRows) return dashboardBaseFilters
    return dashboardBaseFilters.map((base) => {
      const field = dashboardFieldMap[base.key]
      if (!field) return base
      const counts = new Map<string, number>()
      for (const row of tableRows) {
        const v = String(row[field] ?? "")
        if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
      }
      const options: FilterOption[] = Array.from(counts.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([value, count]) => ({ label: value, value, count, initialCount: count }))
      return { ...base, options }
    })
  }, [tableRows])
}
```

Why client-side: `tableRows` is already part of the summary response, avoids a
second API call, and 3 filters on ~100 rows is trivial work.

#### 2f — Index barrel

**File:** `features/dashboard/tanstack/index.ts`

Export all hooks, types, `QueryProvider`.

---

### Step 3 — Update `GET /api/dashboard` to accept filter params

**File:** `app/api/dashboard/route.ts`

At the top of the `GET` handler, parse filter params:

```ts
const { searchParams } = new URL(request.url)
const companyFilter  = searchParams.get("company")?.split(",").filter(Boolean) ?? []
const investorFilter = searchParams.get("investor")?.split(",").filter(Boolean) ?? []
const projectFilter  = searchParams.get("project")?.split(",").filter(Boolean) ?? []
```

Apply filters to the Supabase queries:

| Query | Filter logic |
|---|---|
| `projectCount` | If `companyFilter.length`, add `.in("company_id", matchingCompanyIds)` |
| `allProjects` | Same company filter |
| `allAllocations` | If `investorFilter`, filter by investor org name. If `projectFilter`, filter by project address. |
| `projectsWithCompany` | company filter |
| `leverageEquityProjects` | company + investor + project filters |
| `recentAllocationsForTable` | company + investor + project filters |
| `upcomingExpirations` | project filter |

Strategy: since Supabase `.in()` requires IDs, we may need to:
1. First query company IDs matching `companyFilter` names.
2. First query project IDs matching `projectFilter` addresses.
3. First query org IDs matching `investorFilter` names.
4. Then apply `.in("id", ids)` or `.in("company_id", ids)` to the main queries.

Alternatively, filter `tableRows` and aggregated results post-query if the
dataset is small enough (current: ~100 allocations).

**Chosen approach:** Post-query filtering.
- Run the same parallel queries as today (no Supabase filter changes).
- After fetching, filter the raw arrays in JS before aggregating.
- This avoids complex multi-step Supabase queries and keeps the route simple.
- Performance is fine for ~100 allocations / ~44 projects.

Pseudocode:
```ts
// After the parallel fetch, before aggregation:
let filteredAllocationsForTable = recentAllocationsForTable ?? []

if (companyFilter.length) {
  filteredAllocationsForTable = filteredAllocationsForTable
    .filter((a: any) => companyFilter.includes(a.project?.company?.name))
}
if (investorFilter.length) {
  filteredAllocationsForTable = filteredAllocationsForTable
    .filter((a: any) => investorFilter.includes(a.investor_org?.name))
}
if (projectFilter.length) {
  filteredAllocationsForTable = filteredAllocationsForTable
    .filter((a: any) => projectFilter.includes(a.project?.address))
}

// Derive the set of project IDs that survive filtering
const activeProjectIds = new Set(
  filteredAllocationsForTable.map((a: any) => a.project?.id).filter(Boolean)
)

// Filter leverageEquityProjects, allProjects, allAllocations etc.
// by activeProjectIds before aggregating.
```

The aggregation functions (`sumPortfolioAfterRepairValue`,
`buildLeverageEquityChartRows`, etc.) then receive the filtered arrays.

`tableRows` is always built from the filtered set.

---

### Step 4 — Create `features/dashboard/index.tsx`

This is the main `'use client'` page component.

Reference: `page-client/page.tsx`

```
'use client'

QueryProvider wraps DashboardPageContent

DashboardPageContent:
  1. useUrlFilters() → getList("company"), getList("investor"), getList("project")
  2. Build filters object: { company, investor, project }
  3. useDashboardSummary(filters) → { data: summary, isLoading, error }
  4. useDashboardFilterOptions(summary?.tableRows) → filterConfigs with options
  5. Get variant from useAppSelector (existing permission logic)

  Render:
    <header> PageHeader + ActionButtons </header>
    <FiltersHeader
      filters={filterConfigs}
      searchConfig={...}  // optional, can omit if showSearch=false
      config={dashboardFiltersHeaderConfig}
    />
    {isLoading ? <Loading /> : <DashboardContent summary={summary} variant={variant} />}
```

No `FilteringWrapper`, no `data` state, no manual `useEffect` fetch.

---

### Step 5 — Create `features/dashboard/dashboard-content.tsx`

Copy from `features/dashboard/dashboard-content.tsx` with these changes:

- **Remove** internal `useDashboard().getSummary()` + `useEffect` + `useState`.
- **Remove** `data`, `filteredData`, `activeFilters`, `columns` props.
- **Add** `summary: DashboardSummary | null` prop.
- **Keep** `variant` prop.
- Keep all chart/card `useMemo` derivations (they already read from `summary`).
- Keep risk notification slider logic.

New interface:
```ts
interface DashboardContentProps {
  summary: DashboardSummary | null
  variant?: 'full' | 'limited'
}
```

---

### Step 6 — Copy shared components

**Directory:** `features/dashboard/components/`

Copy these directories/files from `features/dashboard/components/`:
- `barchart/` (BarChart.tsx, BarChartContainer-v1.tsx)
- `piechart/` (PieChart.tsx, PieChartContainer.tsx, PieChartLegend.tsx)
- `timeline/` (Timeline.tsx)
- `action-buttons.tsx`
- `health-card.tsx`
- `notification-card.tsx`
- `notification-items-container.tsx`
- `score-cards-container.tsx`

No changes needed — these are purely presentational.

Also copy `features/dashboard/utils/` → `features/dashboard/utils/`:
- `sort-leverage-equity.ts`

`get-active-columns.ts` and `get-active-values.ts` are no longer needed
(they were for FilteringWrapper's `activeFilters`).

---

### Step 7 — Create the page route

**File:** `app/(root)/dashboard/page.tsx`

```tsx
import PermissionGate from '@/components/permission-gate'
import { ModuleKey } from '@/lib/constants'
import Index from '@/features/dashboard'

const page = () => {
  return (
    <PermissionGate moduleKey={ModuleKey.DASHBOARD}>
      <Index />
    </PermissionGate>
  )
}

export default page
```

---

### Step 8 — Verify & test

1. Run `npx tsc --noEmit` to check for type errors.
2. Navigate to `/dashboard` in the browser.
3. Verify:
   - Health cards load with correct numbers.
   - Pie charts (By Status, By Company) render.
   - Bar chart (Leverage & Equity) renders with scroll + bar size dropdown.
   - Company / Investor / Project dropdown filters appear.
   - Selecting a filter updates the URL and re-fetches summary data.
   - Health cards, charts, and bar chart reflect the filtered subset.
   - Clearing filters restores the full summary.
   - `variant="limited"` still works (project manager view).
   - Risk notification slider still opens.
4. Compare side-by-side with `/dashboard` to confirm parity.

---

## File tree (new files)

```
features/dashboard/
├── index.tsx
├── dashboard-content.tsx
├── config/
│   └── dashboard-filter-config.ts
├── tanstack/
│   ├── index.ts
│   ├── key-factory.ts
│   ├── handler.ts
│   ├── use-dashboard-summary.ts
│   ├── use-dashboard-filter-options.ts
│   └── query-provider.tsx
├── components/
│   ├── action-buttons.tsx
│   ├── health-card.tsx
│   ├── notification-card.tsx
│   ├── notification-items-container.tsx
│   ├── score-cards-container.tsx
│   ├── barchart/
│   │   ├── BarChart.tsx
│   │   └── BarChartContainer-v1.tsx
│   ├── piechart/
│   │   ├── PieChart.tsx
│   │   ├── PieChartContainer.tsx
│   │   └── PieChartLegend.tsx
│   └── timeline/
│       └── Timeline.tsx
└── utils/
    └── sort-leverage-equity.ts

app/(root)/dashboard/
└── page.tsx

app/api/dashboard/route.ts  (modified — add filter param parsing)
```

---

## Order of implementation

1. Step 0 — `npm install @tanstack/react-query`
2. Step 1 — Filter config
3. Step 2 — TanStack plumbing (provider, keys, handler, hooks)
4. Step 6 — Copy shared components + utils
5. Step 5 — Dashboard content (simplified)
6. Step 4 — Index page (main wiring)
7. Step 3 — API route update (filter params)
8. Step 7 — Page route
9. Step 8 — Type check + manual testing
