# Kanban — stable droppable resolution (no flip, no regressions)

**Status:** Implemented in code.

## Problem

### Placeholder “flip” (before / below)

While dragging, the dashed insertion preview could **jump** between two adjacent positions even when the pointer barely moved.

**Why:** Droppable ids used the **visual** pattern `"{columnKey}-{rowIndex}"`. When `virtualPlaceholder` inserted an extra row, the column **reflowed** and the **same card** moved to a **different** `rowIndex`. `@dnd-kit` then reported a **different** `over.id` for the same pointer position → `DRAG_OVER` alternated → UI flipped.

**Note:** Switching collision detection alone (e.g. `closestCenter` instead of `pointerWithin`) did **not** fix this, because the root issue is **id / layout coupling**, not only pointer-vs-rect math.

### First implementation pitfalls (regressions)

An earlier pass fixed the flip using **stable ids** (`k-card:…`, etc.) and **`over.data`** (`kanbanDrop`), but two bugs appeared:

1. **Cross-column / empty column — drop ignored first time**  
   `groupDataByColumn` only creates keys for columns that have at least one item. For an **empty** column, `groupedData[columnKey]` is `undefined`. The resolver gated on `groupedData[columnKey]` being truthy, skipped the Kanban branch, then **`parseCellId`** could not parse `k-*` ids → **`null`** → drop cancelled.

2. **Same-column — no placeholder on first hover**  
   If **`over.data.current`** was not ready on an early frame, the same fallback failed → **`handleDragOver`** returned without dispatching → no preview.

## Solution (current)

### 1. Stable droppable ids (cards)

- **Card cells:** `k-card:${encodeURIComponent(itemId)}`  
  The hovered card’s droppable **id does not change** when a placeholder row shifts visual indices.

### 2. Semantic payload on every droppable

`DroppableCell` merges **`kanbanDrop`** into `useDroppable` `data`:

| Kind          | Meaning |
|---------------|---------|
| `card`        | `itemId` — resolve row with `findIndex` in that column |
| `placeholder` | `dataRowIndex` — insert-before index (matches virtual placeholder) |
| `ghost`       | `dataRowIndex` — source gap in data coordinates |
| `empty`       | `dataRowIndex` — trailing / min-cards empty slot |
| `append`      | Bottom strip — `rowIndex = col.length` |

### 3. Resolver contract

**`resolveKanbanDropPosition`** (`position-calculator.ts`):

1. If `over.data.current` has **`kanbanDrop`** and **`columnKey`**, resolve using  
   **`const col = groupedData[columnKey] ?? []`**  
   so **empty columns** behave like `[]`, not “missing”.

2. Else **`parseKanbanStableCellId(over.id, …)`** — decodes `k-*` strings when `data` is missing (timing on `dragOver` / `dragEnd`).

3. Else **`parseCellId`** for legacy `"{columnKey}-{rowIndex}"` if any code path still emits it.

### 4. Placeholder row uniqueness (separate issue)

Rendering the dashed placeholder **inside** the main column loop with the **loop’s** `rowIndex` for `cellId` avoids **two** droppables sharing the same id (see [kanban-grid-placeholder-duplicate-droppable.md](./kanban-grid-placeholder-duplicate-droppable.md)).

## Files

| Area | File |
|------|------|
| Ids + `resolveKanbanDropPosition` + `parseKanbanStableCellId` | `features/filtering-wrapper-multi-display/features/kanban/utils/dnd/position-calculator.ts` |
| Stable ids + `kanbanDrop` props | `features/filtering-wrapper-multi-display/features/kanban/components/kanban-grid.tsx` |
| `useDroppable` `data` merge | `features/filtering-wrapper-multi-display/features/kanban/components/dnd/droppable-cell.tsx` |
| `handleDragOver` / `handleDragEnd` | `features/filtering-wrapper-multi-display/features/kanban/hooks/dnd/use-kanban-dnd.ts` |

## Manual QA checklist

- [ ] Same column: reorder with placeholder visible; no rapid flip.
- [ ] Cross column: drop onto **empty** column (first try).
- [ ] Cross column: drop onto **non-empty** column (card / bottom strip).
- [ ] Source column: ghost + dashed placeholder when expected.
- [ ] Filtered board (if used): drag still resolves to correct data indices.
