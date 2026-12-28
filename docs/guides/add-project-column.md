# Adding a new column on `projects`

Practical end-to-end checklist for a **new persisted column** on projects (similar in spirit to `status`: enum-like, plain text, FK, etc.).

---

## 1. Database

- **Postgres / Supabase** — Add the column (type, default, nullability, FK if needed).
- **`prisma/schema.prisma`** — Add the field on `Project` so the repo matches the DB (even if you mostly use the Supabase client).

---

## 2. Types and API contracts

- **`lib/types.ts`** (`Project`) — Add the property so TypeScript matches API payloads.
- **`hooks/useProjects.ts`** — Extend `CreateProjectData` (and any GET filter param types such as `GetProjectsParams`) if the field is sent on create/update or used in list filters.

---

## 3. REST handlers

### `app/api/projects/route.ts`

- **GET** — Extend `.select(...)` only if you need joins; scalar columns often come through `*`. Add query param handling if you filter or sort by this field on the simple list route.
- **POST** — Destructure from `body`, validate if needed, include in `insert`.

### `app/api/projects/[id]/route.ts`

- **GET** — Same `.select(...)` considerations if not covered by `*`.
- **PUT** — The update object is spread from the body; it usually works for new scalars unless you need parsing (e.g. dates) or an allowlist.

### Other routes

- Search the repo for `from("projects")` / `projects.` and update any other read/write paths.

---

## 4. Faceted list (`with-facets` + SQL)

### `prisma/functions/get-projects-with-facets.sql`

- The base CTE uses `p.*`, so the value is **usually already on the row**.
- You still need changes if you want:
  - **Sorting** — Whitelist in the `CASE` for `p_sort_specs`.
  - **Filters** — New `p_*` parameter, flag in `row_filter_flags`, and `WHERE` wiring.
  - **Global search** — Extend `f_global_search`.
  - **Facets** — New block (like `status` / `company`) and a `p_facet_columns` entry.

### `app/api/projects/with-facets/route.ts`

- Pass any new RPC parameters from the query string into `supabase.rpc('get_projects_with_facets', { ... })`.

---

## 5. Project board table and filters

- **`features/portfolio-project-board/config/table-config.ts`** — New `allColumns` entry; add to `tableColumns` / `headerColumns` if it should appear in the grid; `filterApiParams` / `getDropdownItems` if it is filterable like `status`.
- **`features/portfolio-project-board/utils/map-api-project-to-board-item.ts`** — Only if the table needs a **derived** shape (e.g. badge `{ label, bg, fg }`) like `owner` / `lender`.
- **`features/portfolio-project-board/index.tsx`** (or filter wiring) — Ensure filter state → API params includes the new field if you added filters (`convertFilterToApiParams`, etc.).

---

## 6. Kanban / board behavior

`status` is special today.

- If the column is **not** `status`, you can usually skip **`projectboard-content.tsx`** column definitions and **`manual-sort`** unless the board is tied to this field.
- If it **replaces or augments** pipeline columns, update **`projectboard-content.tsx`**, **`app/api/projects/manual-sort/route.ts`**, and possibly **create** logic that keys off that field (create currently uses `status` + `manual_sorting`).

---

## 7. UI sliders

- **`project-slider-edit-container.tsx`**, **`project-slider-add-container.tsx`** — State, validation, payload, correct section (align with details).
- **`details-slider/project-details.tsx`** — `DetailRow` / `BadgeDetailRow` and section placement.

---

## 8. Constants and display helpers (if enum or special UI)

- Same idea as **`ProjectStatusEnum`** in **`lib/constants.ts`**, **`project-status-utils.ts`**, badges: add enum, labels, colors if the field is categorical.

---

## 9. Other checks

- **CSV export** (`with-facets`, `export_as=csv`) — Column appears if it is on the row object (often yes with `p.*`).
- **Other features** that list projects (e.g. **portfolio-investors** project tables) — Add column config there if needed.
- **RLS policies** — Rare for a generic new field; verify if policies reference specific columns.
- **`documentation/addons.md`** — Note manual SQL deploys for `get_projects_with_facets` when you change that function.

---

## Summary

Core path: **database**, **`table-config`**, **edit / add / details**. In this app, also plan for **`lib/types`**, **`useProjects`**, **POST** (and any **GET** filters), and—because the board uses **`get_projects_with_facets`**—the **SQL function** and **`with-facets` route** whenever the field needs **filter, sort, facet, or search**. `status` additionally drives **Kanban** and **`manual_sort`**; a generic column may not.
