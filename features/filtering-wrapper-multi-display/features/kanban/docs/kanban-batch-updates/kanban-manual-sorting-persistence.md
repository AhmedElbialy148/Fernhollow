## Kanban Manual Sorting Persistence (Option A)

Goal
- Persist card order per column so drag-and-drop reordering survives refresh across users/sessions.

Approach
- Add a numeric `manual_sorting` column on `projects`.
- When `manualSorting` is enabled in Kanban, persist both column (`status`) and row index (`manual_sorting`) on drop.
- List projects ordered by `(status, manual_sorting ASC, created_at ASC)`.

Steps
1) Schema change (Postgres/Supabase):

```sql
alter table projects add column if not exists manual_sorting int not null default 0;
create index if not exists idx_projects_status_sort on projects (status, manual_sorting asc);
```

alter table projects add column if not exists manual_sorting int not null default 0;
Adds a new integer column named manual_sorting to the projects table.
Only adds it if it doesn’t already exist.
It’s NOT NULL and defaults to 0, so existing rows get 0.
create index if not exists idx_projects_status_sort on projects (status, manual_sorting asc);
Creates a composite index on columns status and manual_sorting (ascending).
Only creates it if it doesn’t already exist.
Speeds up queries that filter/group by status and order by manual_sorting (our Kanban use case).

2) Backend - ordering:
- Ensure project list endpoints order by `status, manual_sorting asc, created_at asc`.

3) Frontend - enable manual sorting:
- In `projectboard-content.tsx`, set `manualSorting: true` in `kanbanConfig`.

4) Frontend - persist on drop:
- Implement `onItemUpdate` to update both `status` and `manual_sorting`:

```ts
onItemUpdate: async (item, newColumnKey, newRowIndex) => {
  await projectsHook.update(item.id, {
    status: newColumnKey,
    manual_sorting: newRowIndex,
  });
}
```

5) Frontend - initial order on load:
- Ensure fetch layer returns projects already ordered by `status, manual_sorting asc, created_at asc` so order matches persisted values.

Notes
- If you use additional sort (e.g., `sortKey`), it will override manual order; omit `sortKey` when using pure manual sorting.


### Updates: key naming and render-phase fix

1) manualSorting → manual_sorting (snake_case) alignment
- Reason: DB column is `manual_sorting`; keep the client item shape consistent for simpler sorting and persistence.
- Files updated:
  - `features/filtering-wrapper-multi-display/features/kanban/utils/group-data.ts`
    - Checks, assignment, and sorting now use `item.manual_sorting` instead of `item.manualSorting`.
  - `features/filtering-wrapper-multi-display/features/kanban/hooks/use-kanban-state.ts`
    - On drag end, recalculation now writes `item.manual_sorting` for source and target columns.
  - `features/portfolio-project-board/projectboard-content.tsx`
    - `onItemUpdate` persists `{ status, manual_sorting }` via `projectsHook.update`.
  - `app/api/projects/route.ts`
    - List ordering uses `.order("status").order("manual_sorting").order("created_at")`.
  - `hooks/useProjects.ts`
    - Update payload type supports `manual_sorting`.

2) setTimeout deferral in onItemUpdate (render-phase setState fix)
- Issue: React warning “Cannot update a component while rendering a different component” happens when an async hook method (that sets state like `setLoading(true)`) is called synchronously during `KanbanContainer`’s render/dispatch cycle.
- Fix: Defer the persistence call to the next macrotask so it runs after render.

Example:
```ts
onItemUpdate: (item, newColumnKey, newRowIndex) => {
  setTimeout(async () => {
    await projectsHook.update(item.id, {
      status: newColumnKey,
      manual_sorting: newRowIndex,
    });
    // optionally notify parent here as well
  }, 0);
}
```

Effect:
- Prevents state updates (e.g., `setLoading(true)`) from firing during render, eliminating the React warning.
- Keeps DnD UX responsive; persistence happens immediately after the frame.

### Phase 2: Sparse ordering with decimal manual_sorting

Problem
- With integer positions, moving a card into an existing position can cause duplicate values (e.g., two cards at `2`). On refresh they may swap because they share the same number.

Solution
- Use a decimal (numeric) `manual_sorting` and assign midpoints between neighbors so only the moved card is updated.

SQL (create decimal column fresh)
```sql
alter table projects add column if not exists manual_sorting numeric(24,6) not null default 0;
create index if not exists idx_projects_status_sort on projects (status, manual_sorting asc);
```

SQL (convert existing int to decimal)
```sql
alter table projects alter column manual_sorting type numeric(24,6) using manual_sorting::numeric;
```

Client logic
- Compute a midpoint using neighbors in the target column and persist only the moved card’s value.
- Implementation details and locations:

1) Utility to compute sparse manual_sorting
- File: `features/filtering-wrapper-multi-display/features/kanban/utils/manual-sorting.ts`
```ts
export function computeManualSortingForDrop<T = any>(
    columnItems: T[],
    targetIndex: number,
    key: string = 'manual_sorting',
    step: number = 1024,         // large gap to reduce collisions
    epsilon: number = 1e-6       // tiny nudge if equal
  ): number {
    const get = (i: number | undefined) =>
      i == null ? undefined : (columnItems[i] as any)?.[key]
  
    const prev = get(targetIndex - 1)
    const next = get(targetIndex)
  
    // Only item
    if (prev == null && next == null) return 0
  
    // Moved to top
    if (prev == null) {
      const candidate = Number(next) - step
      // guard if somehow equals next
      return candidate === Number(next) ? candidate - epsilon : candidate
    }
  
    // Moved to bottom
    if (next == null) {
      const candidate = Number(prev) + step
      return candidate === Number(prev) ? candidate + epsilon : candidate
    }
  
    // Between neighbors
    const a = Number(prev)
    const b = Number(next)
    if (a === b) return a + epsilon
    return (a + b) / 2
  }
```

2) Compute and pass manual_sorting from reducer callback
- File: `features/filtering-wrapper-multi-display/features/kanban/hooks/use-kanban-state.ts`
```ts
import { computeManualSortingForDrop } from '../utils/manual-sorting'

// ...inside DRAG_END case, after splice insertIndex is known:
const newManualSorting = computeManualSortingForDrop(
  newGroupedData[targetColumn] as any[],
  insertIndex,
  'manual_sorting'
)

if (onItemUpdate) {
  Promise.resolve(
    onItemUpdate(updatedItem, targetColumn, newManualSorting)
  ).catch((error) => console.error('❌ Error in onItemUpdate:', error))
}
```

3) Persist status + manual_sorting (and defer to avoid render-phase state updates)
- File: `features/portfolio-project-board/projectboard-content.tsx`
```ts
onItemUpdate: async (item, newColumnKey, newManualSorting) => {
  setTimeout(async () => {
    try {
      await projectsHook.update(item.id, {
        status: newColumnKey,
        manual_sorting: newManualSorting,
      })
      // Optional: parent notification
      if (onProjectStatusChange) {
        onProjectStatusChange(item.id, newColumnKey)
      }
    } catch (e) {
      console.error(e)
    }
  }, 0)
}
```

Notes
- Periodically recompact a column only if values get extremely close; normal operations need just one-row updates.

For later fix (edge cases observed)
- Duplicate 0 at end: New cards occasionally received `manual_sorting = 0` and appeared mid-column when legacy rows lacked `manual_sorting`. Mitigation:
  - Compute end+1 from the last item in the target column (in display order). If no finite value exists, fall back to `columnItems.length` (bottom), not 0.
  - Set `manual_sorting` on temp add (client) and immediately after create (server UUID) before any refetch.
- Decimal handling: Ensure the DB column type is `numeric(...)` and client comparators use `Number(value)` (avoid `parseInt`) so values like 2.5 persist and sort correctly.
- Legacy rows: Backfill `manual_sorting` only when undefined/null during grouping; never overwrite valid decimals.
- Optional backend default: Consider DB-side default to set `manual_sorting = coalesce(max(manual_sorting), -1) + 1` within the same status upon insert to avoid races and simplify client logic.
*** End Patch***}렵니다! ***!
