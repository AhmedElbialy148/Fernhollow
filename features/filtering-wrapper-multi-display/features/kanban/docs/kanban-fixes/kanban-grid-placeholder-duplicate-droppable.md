# Kanban grid — infinite drag-over loop & duplicate droppable IDs

**Status:** In-loop placeholder + unique per-row ids are **implemented**. For stable semantic resolution (no flip) and empty-column handling, see [kanban-stable-droppable-resolution.md](./kanban-stable-droppable-resolution.md).

## Symptoms

- While dragging, hovering a card causes the insertion placeholder to **oscillate** (jump up/down).
- Console / React: **Maximum update depth exceeded** (often pointing at `DroppableCell` in `kanban-grid.tsx` ~line 310 and `DndContext` in `kanban-container.tsx`).
- Reducer keeps receiving **`DRAG_OVER`** / **`CLEAR_VIRTUAL_PLACEHOLDER`** in a tight loop.

## Root cause

In `features/filtering-wrapper-multi-display/features/kanban/components/kanban-grid.tsx`, `renderColumn`:

1. **`itemsWithPlaceholder`** already includes a **`type: 'placeholder'`** entry (from `allPositions` / sort — `virtualPlaceholder.rowIndex`).
2. The main **`for` loop** hits that entry and **`continue`**s — so **no** cell is rendered for that slot in the loop.
3. **After** the loop, **`cells.splice(placeholderIndex, 0, …)`** inserts **another** `DroppableCell` with  
   `placeholderCellId = createCellId(column.key, placeholderIndex)` where `placeholderIndex === virtualPlaceholder.rowIndex`.
4. The **next** loop iteration that renders a **card** uses **`rowIndex`** as the loop index. After skipping the placeholder row, the first card that follows sits at **`rowIndex === virtualPlaceholder.rowIndex`** and gets **`createCellId(column.key, rowIndex)`** — **the same id** as the spliced placeholder.

**Result:** two **`useDroppable`** registrations share the **same `id`**. @dnd-kit expects unique droppable ids; collisions yield unstable **`over`** targets, **`handleDragOver`** flips between states, **`dispatch`** runs every frame → **infinite re-renders**.

Layout also shifts each time `virtualPlaceholder` updates, which feeds the collision feedback loop.

## Related code (reference)

- `kanban-grid.tsx` — `renderColumn`: placeholder in `itemsWithPlaceholder`, `continue` on `placeholder`, then `splice` with `createCellId(column.key, placeholderIndex)`.
- `use-kanban-dnd.ts` — `handleDragOver` → `DRAG_OVER` / `CLEAR_VIRTUAL_PLACEHOLDER` from `parseCellId(over.id)`.
- `use-kanban-state.ts` — `DRAG_OVER` dedupes identical `{ columnKey, rowIndex }` (does not help when `over` oscillates).

## Fix plan (preferred — minimal contract change)

**Goal:** One droppable per visual slot, **unique** `createCellId(columnKey, rowIndex)` per slot, **no** duplicate ids. Keep existing **`parseCellId`** / **`DRAG_END`** / reducer semantics (cell row index = drop target index).

### Step 1 — Render placeholder inside the main loop

- In `renderColumn`, when `cellContent?.type === 'placeholder'`:
  - **Do not** `continue`.
  - Render a **`DroppableCell`** with `cellId={createCellId(column.key, rowIndex)}` and `rowIndex={rowIndex}` (the loop index = position in the final ordered list).
  - Inner UI: dashed strip (same styles as today’s spliced placeholder `div`).

### Step 2 — Remove the duplicate splice block

- Delete the block:

  `if (hasPlaceholder) { cells.splice(placeholderIndex, 0, <DroppableCell … placeholderCellId …>) }`

- Placeholder must exist **only** as the in-loop branch above.

### Step 3 — Verify loop / `cellCount` still match `itemsWithPlaceholder`

- `cellCount` is derived from `itemsWithPlaceholder.length` (+ bottom zone / trailing empty rules). After Step 1–2, every `itemsWithPlaceholder[i]` should map to **exactly one** pushed cell (placeholder, item, or ghost), so counts stay consistent.

### Step 4 — Ghost and bottom zone

- **Ghost** (`type === 'ghost'`): keep current behavior (still rendered inside a `DroppableCell` in the loop).
- **Bottom drop zone** (`showBottomZone`): unchanged; still appended after the loop if applicable.

### Step 5 — Manual QA

- [ ] Drag within same column: placeholder stable; no max-depth error.
- [ ] Cross-column drag: drop target and order correct.
- [ ] Source column: ghost vs dashed placeholder when hovering same index — unchanged intent.
- [ ] Empty column / `minCards` — still droppable.
- [ ] Same-column **no-op** hover (`isSameColumnKanbanDropNoOp` / `CLEAR_VIRTUAL_PLACEHOLDER`) still behaves as implemented.

## Alternatives (not recommended first)

| Approach | Downside |
|----------|----------|
| Special placeholder ids (`-ph`, `::`) | Must extend **`parseCellId`** and every consumer of **`over.id`**; higher regression risk. |
| Only splice, remove placeholder from `allPositions` | Must re-index all card `cellId`s so nothing collides with spliced index; easier to get wrong. |

## File to change

- Primary: `features/filtering-wrapper-multi-display/features/kanban/components/kanban-grid.tsx` (`renderColumn` only, unless QA finds edge cases).

---

*Addendum: after this fix, optional cleanup — reduce `console.log` noise in `use-kanban-dnd.ts` / `use-kanban-state.ts` if desired (unrelated to the loop bug).*
