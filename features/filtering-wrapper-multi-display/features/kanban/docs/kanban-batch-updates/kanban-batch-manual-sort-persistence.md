# Kanban manual sort — batch persistence after drop

## Goal

When a card is **dropped**, persist column order so the DB matches the board. Use a **batch of row updates** (e.g. Supabase `.update().eq('id', …)` per row, or one SQL `UPDATE`) for **only the affected columns**, not the whole table. Avoid `upsert` with partial rows — Postgres still validates NOT NULL on the insert leg (e.g. `address`).

## Schema assumption (verified)

- `projects.manual_sorting` is stored as **integers** (no decimals). All existing rows use whole numbers.
- Sort order within a Kanban column is **`0 .. n-1`** per `status`, matching the reducer after `manualSorting` reindex.

No decimal / midpoint migration is required for this plan.

## Why batch update

- **Consistent**: no half-applied reorder on the server.
- **Simple mental model**: after drop, write exactly the slices that changed.
- **Matches UI**: same indices as the reducer’s in-memory state (integer `manual_sorting` per column).
- **Easier debugging**: log one payload array and compare to `KanbanUpdateContext`.

## Flow (implemented / to wire)

1. **Reducer** (`features/filtering-wrapper-multi-display/features/kanban/hooks/use-kanban-state.ts`, `DRAG_END`):
   - Moves card; if `manualSorting`, reindexes `manual_sorting` to `0..n-1` on **source** and **target** columns.
   - Sets `updatedItem[columnKey] = targetColumn`.
   - Calls `onItemUpdate(updatedItem, targetColumn, insertIndex, kanbanUpdateContext)`.

2. **`KanbanUpdateContext`** (`features/filtering-wrapper-multi-display/features/kanban/types/kanban-types.ts`):
   - `data` — flat array from `flattenGroupedData(newGroupedData)` (see `features/.../kanban/utils/group-data.ts`).
   - **`groupedData`** — full post-drop `Record<columnKey, T[]>`; use this for batch row building (flat `data` alone does not preserve per-column row order safely).
   - **`sourceColumn`** — column the card was dragged **from** (for knowing which columns to sync).
   - **`targetColumn`** — column dropped **into** (same as second callback arg when column key is the board column).

3. **Consumer** (`features/portfolio-project-board/projectboard-content.tsx`, `kanbanConfig.onItemUpdate`):
   - Compute `colsToSync` with `getAffectedColumnKeys(sourceColumn, targetColumn)` from  
     `features/filtering-wrapper-multi-display/features/kanban/utils/manual_sorting.ts`.
   - Build rows with `buildManualSortUpsertRowsFromGrouped(kanbanUpdateContext.groupedData, colsToSync, columnKey, cardKey)`.
   - `POST`/`PATCH` those rows to the **batch backend** below (do not expose service-role Supabase in the browser).

4. **On success**: refetch or merge; **on failure**: toast and optionally revert local state.

## Only affected columns

- **`colsToSync`** = unique `{ sourceColumn, targetColumn }` (one entry if same-column reorder).
- Batch rows = only cards in those column arrays **after** the drop, each with `id`, `status` (or your `columnKey`), `manual_sorting`.

Do **not** send every project on the board.

## Utilities

File: `features/filtering-wrapper-multi-display/features/kanban/utils/manual_sorting.ts`

| Export | Purpose |
|--------|---------|
| `getAffectedColumnKeys` | `sourceColumn` + `targetColumn` deduped |
| `isKanbanTempCardId` | Skip `new-…` placeholder ids in batch |
| `buildManualSortUpsertRowsFromGrouped` | `{ id, [columnKey], manual_sorting }[]` from grouped slices |

Legacy sparse / decimal approach (optional): `app/development/NY-kanban-manual-sorting-persistence.md` — not needed while using integer indices.

---

## Backend steps (checklist)

Implement in order. File paths follow this repo (`createAdminClient`, `getUserData`, `isInternal`).

### B1 — Confirm DB column type

- In Supabase (or `\d projects` in psql), confirm `manual_sorting` is **`integer`** (or `bigint` if you prefer).
- If anything is still `numeric`/`decimal`, run a one-time migration, then proceed (you’ve already verified data are whole numbers):

```sql
ALTER TABLE projects
  ALTER COLUMN manual_sorting TYPE integer
  USING ROUND(manual_sorting)::integer;
```

### B2 — Composite index for list ordering (likely already exists)

- **Script:** `prisma/functions/idx-projects-status-manual-sort.sql` — run in Supabase SQL editor or psql (idempotent `CREATE INDEX IF NOT EXISTS`).
- Kanban list queries order by `status`, `manual_sorting`, `created_at` (see `app/api/projects/route.ts`).

### B3 — New API route for batch manual sort

- **Implemented:** `app/api/projects/manual-sort/route.ts` (`PATCH`).
- **Method**: `PATCH` or `POST`.
- **Auth**: mirror `PUT` on `app/api/projects/[id]/route.ts` — require `isInternal(userData)` (or your stricter rule). Return `401`/`403` otherwise.
- **Body** (suggested shape):

```json
{
  "updates": [
    { "id": "uuid", "status": "active construction", "manual_sorting": 0 }
  ]
}
```

- **Validation**:
  - `updates` must be a non-empty array.
  - Each item: `id` (uuid string), `status` (non-empty string, same values as board), `manual_sorting` (integer ≥ 0).
  - Reject unknown fields or cap array length (e.g. max 200) to limit abuse.

### B4 — Persist with Supabase (single round-trip)

- **Implemented** in `manual-sort/route.ts`: parallel `.update({ status, manual_sorting }).eq('id', id)` per row (via `sanitizeUpdates` whitelist). Not `upsert` — partial upserts fail NOT NULL columns such as `address`.
- Use `createAdminClient()` like other project routes.
- **Whitelist** payload fields: only `id`, `status`, `manual_sorting` — updates must not touch other columns.
- On Supabase error, return `500` with a safe message; log server-side detail.

### B5 — Optional: server-side sanity checks

- **Implemented:** `select('id').in('id', ids)` — all ids must exist before updates.
- **Authorization**: if non-internal users may reorder later, reuse the same visibility rules as `GET /api/projects` before applying updates (more work; skip until product requires it).

### B6 — Wire the client

- **Implemented**
  - `hooks/useProjects.ts` — `reorderManualSort(updates)` → `PATCH /api/projects/manual-sort` (does not toggle global `loading`). Type: `ProjectManualSortUpdate`.
  - `hooks/index.ts` — re-exports `ProjectManualSortUpdate`.
  - `features/portfolio-project-board/projectboard-content.tsx` — `onItemUpdate` builds rows via `getAffectedColumnKeys` + `buildManualSortUpsertRowsFromGrouped`, calls `reorderManualSort`, sets `kanbanConfig.loadingItemIds` (merged with `loadingProjectIds`), refetches via `getAll` on success.

### B7 — Optional unique constraint (after batch is stable)

- Only add if every `(status, manual_sorting)` pair is unique per board scope and you apply changes in **one** batch per drag.

```sql
-- Global board: same as below. Per-company board: include company_id in the index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_status_manual_sort_unique
  ON projects (status, manual_sorting);
```

- **Caveats**: clean duplicate pairs first; multi-step clients without a transaction can violate uniqueness mid-flight.

---

## Files touched or created (B2–B6 + Kanban → batch pipeline)

Paths are repo-relative from the project root.

### Created

| File | Role |
|------|------|
| `prisma/functions/idx-projects-status-manual-sort.sql` | **B2** — idempotent index on `(status, manual_sorting ASC)`; run in Supabase SQL editor. |
| `app/api/projects/manual-sort/route.ts` | **B3–B5** — `PATCH` batch manual sort: validate body, verify ids exist, parallel `update` per row (not `upsert`). |

### Modified

| File | Role |
|------|------|
| `hooks/useProjects.ts` | **B6** — `reorderManualSort`, `ProjectManualSortUpdate`; calls `PATCH /api/projects/manual-sort` without global `loading`. |
| `hooks/index.ts` | **B6** — re-exports `ProjectManualSortUpdate`. |
| `features/portfolio-project-board/projectboard-content.tsx` | **B6** — `onItemUpdate` → `getAffectedColumnKeys` / `buildManualSortUpsertRowsFromGrouped` → `reorderManualSort` → `getAll` + `loadingItemIds`. |
| `features/filtering-wrapper-multi-display/features/kanban/hooks/use-kanban-state.ts` | Builds `KanbanUpdateContext` (`data`, `groupedData`, `sourceColumn`, `targetColumn`) on `DRAG_END`; invokes `onItemUpdate`. |
| `features/filtering-wrapper-multi-display/features/kanban/types/kanban-types.ts` | `KanbanUpdateContext`, `onItemUpdate` signature on `KanbanContainerProps`. |
| `features/filtering-wrapper-multi-display/features/kanban/utils/manual_sorting.ts` | `getAffectedColumnKeys`, `buildManualSortUpsertRowsFromGrouped`, `isKanbanTempCardId`; comments link this doc and the API route. |
| `features/filtering-wrapper-multi-display/filtering-wrapper.tsx` | `kanbanConfig.onItemUpdate` typing / JSDoc. |
| `features/filtering-wrapper-multi-display/features/kanban/kanban-wrapper.tsx` | `onItemUpdate` prop typing / JSDoc. |
| `app/development/kanban-batch-manual-sort-persistence.md` | This plan (updated as behavior changes, e.g. update vs upsert). |

### Related (unchanged here; referenced by flow)

- `features/filtering-wrapper-multi-display/features/kanban/utils/group-data.ts` — `flattenGroupedData` (used when building `KanbanUpdateContext.data`).
- `app/api/projects/route.ts` — list ordering includes `manual_sorting`.
- `app/api/projects/[id]/route.ts` — single-row `PUT` (auth pattern mirrored by manual-sort route).

---

## Reference: existing API

- Single-row update today: `app/api/projects/[id]/route.ts` (`PUT`).
- List ordering: `app/api/projects/route.ts` — `.order('status').order('manual_sorting')…`.

Keep RLS / service-role usage consistent with how `createAdminClient` is used elsewhere.
