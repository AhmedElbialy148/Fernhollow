# Subheadings — manual-sort drag-and-drop (implementation guide)

This document is a **step-by-step checklist** for adding **within-group (and cross-group positional) row reorder** to a subheadings grouped table that today only has **legacy** behaviour: one `DroppableGroup` per section and **cross-group** moves only (`manualSorting === false`).

**Canonical code** in this repo lives under  
`features/filtering-wrapper-multi-display/features/subheadings/`.  
When a step says “implement”, you can **copy patterns from those files** rather than treating long snippets here as the only source of truth.

---

## How to read this doc

| Section | Use it to… |
|--------|------------|
| **Prerequisites** | Confirm data shape and dependencies. |
| **Steps 0–10** | Implement in order; each step builds on the previous. |
| **Reference** (end) | Understand UX rules, architecture, and testing — not a second implementation path. |

**Important:** Long TypeScript blocks below are **summaries**. Prefer matching **actual exports** in `dnd/types.ts`, `dnd/hooks/*`, and `subheadings-container.tsx` after each step.

---

## Prerequisites

- **`@dnd-kit/core`** already in the project (`DndContext`, `DragOverlay`, `useDraggable`, `useDroppable`, `pointerWithin`).
- Rows have a **stable string id** field (default prop name `idKey: 'id'`).
- Rows have a **group field** (e.g. `status`) matching `groupByKey`, and when you want persisted order, a numeric **`manual_sorting`** (or equivalent) per row.
- Optional but typical: **`PATCH /api/projects/manual-sort`** (or your own batch endpoint) plus helpers **`getAffectedColumnKeys`** and **`buildManualSortUpsertRowsFromGrouped`** from `features/filtering-wrapper-multi-display/features/kanban/utils/manual_sorting.ts`.

---

## Baseline vs target

| | **`manualSorting: false` (baseline)** | **`manualSorting: true` (target)** |
|---|--------------------------------------|-------------------------------------|
| Drop targets | Whole group: `DroppableGroup` | Per-row + append + empty-group: `DroppableRowCell` |
| Same-group drag | Ignored / no reorder | Full reorder with preview strip |
| `groupedData` | Derived `useMemo` only | **`useReducer`** owns `groupedData` while dragging |
| Persistence | `subheadingsDragEnd(updatedFlatData)` on cross-group | **`onSubheadingsItemUpdate(ctx)`** after reducer `DRAG_END` (batch); parent often refetches |

---

## Step 0 — Locate the integration points

Before coding, identify in your tree:

1. **`SubHeadingsContainer`** (or equivalent) — wraps rows in `DndContext`, calls `useSubHeadingsDnd`, renders groups.
2. **`filtering-wrapper.tsx`** (or parent) — passes `subheadingsConfig` into the container.
3. **Feature page** — provides `onSubheadingsItemUpdate` / API batch + refresh.

You will add files under `subheadings/dnd/` and extend the container + wrapper props.

---

## Step 1 — Types and context shape

**Add:** `features/.../subheadings/dnd/types.ts`

Define at least:

- **`SubheadingsDragPosition`** — `{ groupKey, rowIndex, cellId }`
- **`SubheadingsUpdateContext<T>`** — `{ data, groupedData, sourceGroup, targetGroup }` for the consumer after a successful drop
- **`SubheadingsBoardState<T>`** — `groupedData`, `activeId`, `dragSource`, `virtualPlaceholder: { groupKey, insertIndex, itemId } | null`
- **`SubheadingsBoardAction`** — including:
  - `DRAG_START`, `DRAG_OVER` (`{ groupKey, insertIndex }`), **`CLEAR_VIRTUAL_PLACEHOLDER`**, `DRAG_END` (`targetInsertIndex`, …), `DRAG_CANCEL`, `UPDATE_DATA`

**Export** these from `dnd/index.ts`.

---

## Step 2 — Constants

**Add:** `dnd/constants.ts`

- **`SUBHEADINGS_DROP_PLACEHOLDER_HEIGHT`** — pixel height of the dashed insertion strip.

Export from `dnd/index.ts`.

---

## Step 3 — Cell ids and pointer → insert index

**Add:** `dnd/utils/position-calculator.ts`

- Separator **`::`** (last occurrence) so group keys may contain `-`.
- **`createCellId(groupKey, rowIndex)`**, **`parseCellId`**, **`findItemPosition(itemId, groupedData, idKey)`**

**Add:** `dnd/utils/insert-index-from-pointer.ts`

- **`computeInsertIndexFromPointer`** — top/bottom half of `over.rect` vs pointer Y; handles append slot and empty group.
- **`getPointerClientYFromDragEvent`** — fallback only; see Step 6 for why.
- **`adjustInsertIndexAfterSameGroupRemoval`** — same-group splice adjustment for gap indices.
- **`isSameGroupManualSortNoOp`** — same-group identity drops (no order change → no API).

Export from `dnd/index.ts`.

---

## Step 4 — `DroppableRowCell`

**Add:** `dnd/components/droppable-row-cell.tsx`

- `useDroppable({ id: cellId, data: { type: 'cell', groupKey, rowIndex, cellId } })`
- Wrapper `div` with `ref={setNodeRef}`, `className="w-full"`

Export from `dnd/index.ts`.

---

## Step 5 — `DraggableRow` (manual mode behaviour)

**Ensure:** `dnd/components/draggable-row.tsx`

- While dragging: **`transform: 'none'`** so the list row does not move under the pointer; **`DragOverlay`** in the container shows the moving copy.
- Passes `groupKey` / `rowIndex` / `itemId` for DnD.

---

## Step 6 — Reducer and legacy helper

**Add / replace:** `dnd/hooks/use-subheadings-state.ts`

1. **`subheadingsBoardReducer`**  
   - **`UPDATE_DATA`** — replace `groupedData` when props-derived data changes (respect **`isManualOnChangeRef`** skip pattern if you use it).  
   - **`DRAG_START` / `DRAG_CANCEL` / `CLEAR_VIRTUAL_PLACEHOLDER`** — as in current repo.  
   - **`DRAG_OVER`** — set `virtualPlaceholder`; dedupe if `{ groupKey, insertIndex }` unchanged.  
   - **`DRAG_END`** — if **`isSameGroupManualSortNoOp`**, only clear drag state (no splice, no `onItemUpdate`). Else remove from source, insert at adjusted index, set `groupByKey`, reindex `manual_sorting` if enabled, then **`onItemUpdate(ctx)`**.

2. **`useSubheadingsReducerState(initialGroupedData, groupByKey, isManualOnChangeRef, onItemUpdate, idKey)`**  
   - Fifth arg **`idKey`** must match row ids used in DnD.

3. Keep **`processGroupChange`** for the **legacy** `manualSorting === false` path.

Export hook + `processGroupChange` from `dnd/index.ts`.

---

## Step 7 — `useSubHeadingsDnd` (dual mode)

**Add / replace:** `dnd/hooks/use-subheadings-dnd.ts`

Single hook, **no conditional hooks** in the container:

- **`manualSorting === false`** — existing behaviour: internal `useState` for `activeId` / `dragSource` / `overId`; `handleDragEnd` returns `{ itemId, targetGroupKey, dragSource }` for group-level drops.
- **`manualSorting === true`** — pass **`dispatch`**, **`groupedData`** (from reducer), **`idKey`**, **`boardState`**, **`pointerCoordinatesRef`**:
  - **`handleDragOver`:** `parseCellId` → `computeInsertIndexFromPointer`; clear placeholder if over **source cell** or **same-group no-op**; else `DRAG_OVER`.
  - **`handleDragEnd`:** same insert index; **no-op** → `DRAG_CANCEL`; else `DRAG_END` with **`targetInsertIndex`**.

Export from `dnd/index.ts`.

---

## Step 8 — Wire `subheadings-container.tsx`

Work through this checklist in order.

### 8.1 Props

Add (with defaults as needed):

- `manualSorting?: boolean`
- `idKey?: string` (default `'id'`)
- `onSubheadingsItemUpdate?: (ctx: SubheadingsUpdateContext<T>) => void | Promise<void>`
- `isManualOnChangeRef?: React.MutableRefObject<boolean>` (optional; avoids `UPDATE_DATA` fighting local reducer updates)
- Keep **`subheadingsDragEnd`** for **legacy** cross-group updates only.

### 8.2 Derived grouped data

In the same `useMemo` that builds groups from `filteredData`:

- When **`manualSorting`**, sort each group’s rows by **`manual_sorting`** ascending.

### 8.3 Reducer + effective `groupedData`

```ts
const { state: boardState, dispatch } = useSubheadingsReducerState<T>(
  derivedGroupedData,
  groupByKey,
  isManualOnChangeRef,
  onSubheadingsItemUpdate,
  idKey
)

const groupedData = manualSorting ? boardState.groupedData : derivedGroupedData
```

### 8.4 Pointer ref + collision detection

`activatorEvent.clientY + delta` is **wrong** for half-row hit-testing. Wrap collision detection:

1. `useRef<{ x: number; y: number } | null>(null)`
2. `collisionDetection` callback: if `args.pointerCoordinates != null`, copy into the ref; **`return pointerWithin(args)`**
3. Pass the ref into **`useSubHeadingsDnd`** as **`pointerCoordinatesRef`** only when `manualSorting`.

### 8.5 DnD hook config

Use the **live** `manualSorting` flag (do not hardcode `true`):

```ts
useSubHeadingsDnd({
  manualSorting,
  dispatch,
  groupedData: manualSorting ? boardState.groupedData : undefined,
  idKey,
  boardState: manualSorting ? boardState : undefined,
  pointerCoordinatesRef: manualSorting ? subheadingsPointerRef : undefined,
})
```

### 8.6 `DndContext`

- `sensors`, `collisionDetection`, `onDragStart`, `onDragOver`, `onDragEnd`, `onDragCancel` from the hook.

### 8.7 `onDragEnd`

```ts
const onDragEnd = (event: DragEndEvent) => {
  if (manualSorting) {
    handleDragEnd(event)
    return
  }
  // Legacy: group-level drop → processGroupChange → subheadingsDragEnd
  ...
}
```

When **`manualSorting`** is on, **do not** rely on `subheadingsDragEnd` running here. The reducer runs **`onSubheadingsItemUpdate`**; the parent typically **refetches** or patches cache so `data` flows back in via **`UPDATE_DATA`**.

### 8.8 Group shell

- **`manualSorting`:** wrap group body in a plain **`div`** (no `DroppableGroup`).
- **Else:** wrap with **`DroppableGroup`** as today.

### 8.9 Rows and droppables

For each group:

- **Empty group:** render **`DroppableRowCell`** with `createCellId(groupKey, 0)` and minimal height so the column is a valid drop target; show the dashed strip when preview `insertIndex === 0`.
- **Non-empty:** for each row, when **`manualSorting`**:
  - Before row `index`, render the **dashed strip** if `virtualPlaceholder.groupKey === groupKey` and `insertIndex === index`.
  - Wrap the row in **`DroppableRowCell`** (`createCellId(groupKey, index)`) → **`DraggableRow`** → table row.
- After the last row, **`DroppableRowCell`** with `rowIndex === groupItems.length` (append slot).
- When **`!manualSorting`**, keep a single wrapper `div` per row (no per-row droppable).

### 8.10 `DragOverlay`

When `dragState.activeId` and `manualSorting`, render a copy of the row (same columns / styling as the list) using the resolved **`draggedItem`**.

---

## Step 9 — `filtering-wrapper.tsx`

Extend **`subheadingsConfig`** with:

- `manualSorting`, `idKey`, `onSubheadingsItemUpdate`, `loadingItemIds`, `isManualOnChangeRef` (as needed)

Pass them through to **`SubHeadingsContainer`**.

---

## Step 10 — Feature consumer (persistence)

Example pattern (project board): in **`onSubheadingsItemUpdate`**:

1. `getAffectedColumnKeys(sourceGroup, targetGroup)`
2. `buildManualSortUpsertRowsFromGrouped(groupedData, colsToSync, columnKey, idKey)`
3. Call your batch API (e.g. `reorderManualSort`)
4. Refetch or update parent `data` so the container receives fresh rows and **`UPDATE_DATA`** syncs the reducer.

**Optional — parent `handleSubheadingsDragEnd`:** If you still call `subheadingsDragEnd` for legacy drags, avoid **duplicate** per-row status PATCHs when `manualSorting` is on and the batch handler already persisted cross-group moves (see note in **Reference → Parent handler**).

---

## Step 11 — Smoke-test checklist

- [ ] Same column: reorder up/down; order and `manual_sorting` match UI after refresh.
- [ ] Cross column: status (or `groupByKey`) updates and order in target column is correct.
- [ ] Empty group accepts a card; placeholder at top when hovering.
- [ ] Drop outside / ESC: drag state clears; no partial updates.
- [ ] Hovering **source row** cell: no insertion strip.
- [ ] **Identity** hover (another row’s cell that maps to same order): no strip; drop does not call **`onSubheadingsItemUpdate`**.
- [ ] Half-row preview: pointer Y vs row midline (not `activator + delta`).

---

# Reference

## Drop preview UX (subheadings vs Kanban grid)

1. **One strip at a time**, only in the group matching `virtualPlaceholder.groupKey`.
2. **Strip is not a data row** — driven by `virtualPlaceholder.insertIndex` (gap before that index; `length` = append).
3. **Pointer Y** from collision **`pointerCoordinates`** via ref (Step 8.4).
4. **No in-list ghost** — row stays full; overlay only.
5. **Source cell** and **same-group no-op** → `CLEAR_VIRTUAL_PLACEHOLDER` / `DRAG_CANCEL` on drop.

## Architecture (short)

- **Cell id:** `groupKey::rowIndex` (`::` separator).
- **Reducer** owns **`groupedData`** when `manualSorting`; **`DRAG_END`** splices and calls **`onSubheadingsItemUpdate`**.
- **Legacy** path unchanged when `manualSorting === false`.

## File map

```
subheadings/
├── dnd/
│   ├── types.ts
│   ├── constants.ts
│   ├── index.ts
│   ├── hooks/use-subheadings-state.ts
│   ├── hooks/use-subheadings-dnd.ts
│   ├── utils/position-calculator.ts
│   ├── utils/insert-index-from-pointer.ts
│   └── components/droppable-row-cell.tsx, draggable-row.tsx, …
└── subheadings-container.tsx
```

| Subheadings | Kanban analogue |
|-------------|-----------------|
| `position-calculator` (`::`) | `kanban/utils/dnd/position-calculator.ts` (`-`) |
| `use-subheadings-state` | `use-kanban-state` |
| `use-subheadings-dnd` | `use-kanban-dnd` |
| `DroppableRowCell` | `DroppableCell` |

## Dependencies

- `@dnd-kit/core` — explicit droppables per slot; **no** `@dnd-kit/sortable` required for this design.
- Batch manual sort API + `manual_sorting` field on rows (or your equivalent).

## Parent handler note (`portfolio-project-board/index.tsx`)

**As-built:** `handleSubheadingsDragEnd` may still run **`projectsHook.update`** per row when `status` changes vs previous `data`. For **same-group** reorder, status does not change → no extra calls. For **cross-group** subheadings drags, batch **`onSubheadingsItemUpdate`** may already PATCH those rows — consider gating the per-row loop when the subheadings view uses **`manualSorting`** to avoid duplicate API work.

## Optional follow-ups

- **Mobile / touch:** improve pointer Y via `changedTouches` in the fallback helper if needed.
- **Collapsed groups:** current build does not auto-expand; placeholder only when the group is expanded.

---

**Status:** Implemented in this repository; this guide describes how to add or re-apply the same behaviour elsewhere.
