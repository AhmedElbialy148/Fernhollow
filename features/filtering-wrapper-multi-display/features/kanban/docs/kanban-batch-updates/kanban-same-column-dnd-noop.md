# Kanban — same-column “identity” drop (no-op) handling

**Status:** Implemented in this repository.

## Problem

Kanban already skipped redundant work when dropping on the **source card’s** cell in some flows, but hovering **another** card’s droppable in the **same column** could still:

- show a **virtual placeholder** even when the computed drop would leave **card order unchanged**, and/or  
- dispatch **`DRAG_END`**, splice/reindex, and run **`onItemUpdate`** / batch manual-sort even when the column’s **`cardKey` order was identical** before and after.

Subheadings manual-sort uses gap indices (`insertIndex`) and **`isSameGroupManualSortNoOp`**. Kanban uses **cell row indices** and **`calculateInsertPosition`**; the fix mirrors the same *idea* with Kanban’s insert rules.

## Behaviour (after fix)

| Situation | Drag over | Drop |
|-----------|-----------|------|
| `over` is **source** cell (same `columnKey` + `rowIndex` as `dragSource`) | `CLEAR_VIRTUAL_PLACEHOLDER` | N/A (still normal `DRAG_END` path unless caught below) |
| Same column, target cell implies **identity order** (per simulation below) | `CLEAR_VIRTUAL_PLACEHOLDER` | `DRAG_CANCEL` — **no** reducer splice, **no** `onItemUpdate` |
| Cross-column move | Unchanged | Unchanged |
| Reducer `DRAG_END` | — | If identity is detected again, clear drag state only (defence in depth) |

**Cross-column** moves are never treated as no-op (`isSameColumnKanbanDropNoOp` returns `false` when `sourceColumn !== targetColumn`).

## Core helper

**File:** `features/filtering-wrapper-multi-display/features/kanban/utils/dnd/position-calculator.ts`

**`isSameColumnKanbanDropNoOp(groupedData, cardKey, sourceColumn, sourceRow, targetColumn, targetRow)`**

1. If not same column → `false`.
2. Clone the column’s items, **`splice` out** the source row (same as reducer).
3. Compute **`insertIndex`** with existing **`calculateInsertPosition(sourcePos, targetPos)`** — this matches **`kanbanReducer` `DRAG_END`** (`targetRow` vs `targetRow - 1` when moving down in-column).
4. **`splice(insertIndex, 0, dragged)`**.
5. Compare **`cardKey`** id arrays before vs after; if equal → **no-op** (`true`).

Exported next to **`createCellId`**, **`parseCellId`**, **`findItemPosition`**, **`calculateInsertPosition`**.

## Reducer and types

**File:** `features/filtering-wrapper-multi-display/features/kanban/types/kanban-types.ts`

- New action: **`CLEAR_VIRTUAL_PLACEHOLDER`** (no payload).

**File:** `features/filtering-wrapper-multi-display/features/kanban/hooks/use-kanban-state.ts`

- **`CLEAR_VIRTUAL_PLACEHOLDER`** case: set `virtualPlaceholder` to `null` if it was set.
- Early exit at start of **`DRAG_END`** (after resolving `draggedItem`): if **`isSameColumnKanbanDropNoOp(...)`**, return state with `activeId`, `dragSource`, `virtualPlaceholder` cleared — **no** grouped data mutation, **no** `onItemUpdate`.
- **`kanbanReducer`** now receives **`cardKey`** (string) so the no-op check can compare ids.
- **`useKanbanState`** signature: pass **`cardKey`** (default `'id'`) **before** **`onItemUpdate`** so the wrapped reducer closes over the correct id field.

**Caller:** `kanban-container.tsx` passes **`cardKey`** into **`useKanbanState`**.

## DnD hook

**File:** `features/filtering-wrapper-multi-display/features/kanban/hooks/dnd/use-kanban-dnd.ts`

- Optional 5th argument: **`boardState?: Pick<KanbanState, 'dragSource'>`**.
- **`handleDragOver`:** after `parseCellId`, if over **source cell** → `CLEAR_VIRTUAL_PLACEHOLDER`. Else if **`isSameColumnKanbanDropNoOp`** using `boardState.dragSource` → `CLEAR_VIRTUAL_PLACEHOLDER`. Else **`DRAG_OVER`** as before.
- **`handleDragEnd`:** resolve source from **`boardState.dragSource`** when present (with **`createCellId`** for a valid `cellId` on the synthetic position); fallback **`findItemPosition`**. If **`isSameColumnKanbanDropNoOp`** → **`DRAG_CANCEL`** instead of **`DRAG_END`**.

**Caller:** `kanban-container.tsx`:

```ts
useKanbanDnd(dispatch, state.groupedData, cardKey, manualSorting, {
  dragSource: state.dragSource,
})
```

## Related docs / code

- Batch persistence overview: `features/filtering-wrapper-multi-display/features/kanban/utils/manual_sorting.ts` (header comment mentions this no-op behaviour).
- Plan for batch Kanban persistence: `app/development/kanban-batch-manual-sort-persistence.md`.
- Subheadings analogue (gap-based indices): `app/development/subheadings-manual-sort.md` → **`isSameGroupManualSortNoOp`** in `insert-index-from-pointer.ts`.

## Quick test ideas

- Same column: drag card A, hover another card’s slot that would leave order unchanged → placeholder hidden; drop does not trigger batch/API.
- Same column: real reorder → placeholder and drop behave as before.
- Cross column → still updates column field and persistence as before.
