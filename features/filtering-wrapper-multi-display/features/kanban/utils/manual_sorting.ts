/**
 * Manual sorting — persistence helpers for Kanban drag/drop.
 *
 * **Plan (batch update after drop):** `app/development/kanban-batch-manual-sort-persistence.md`
 *
 * Related code:
 * - `features/filtering-wrapper-multi-display/features/kanban/hooks/use-kanban-state.ts` — `DRAG_END` moves card,
 *   reindexes `manual_sorting` on **source** and **target** columns, builds `KanbanUpdateContext` for `onItemUpdate`.
 *   Same-column **identity** drops (no order change) clear drag state only — see `isSameColumnKanbanDropNoOp` in
 *   `utils/dnd/position-calculator.ts` and `CLEAR_VIRTUAL_PLACEHOLDER` on drag-over.
 * - `features/filtering-wrapper-multi-display/features/kanban/types/kanban-types.ts` — `KanbanUpdateContext`
 *   (`data`, `groupedData`, `sourceColumn`, `targetColumn`).
 * - `features/filtering-wrapper-multi-display/features/kanban/utils/group-data.ts` — `flattenGroupedData` (used when
 *   building context); regroup with `groupDataByColumn` if you need slices from flat `data`.
 * - `features/portfolio-project-board/projectboard-content.tsx` — `kanbanConfig.onItemUpdate` (wire batch/API here).
 * - `app/api/projects/manual-sort/route.ts` — batch `PATCH` for `status` + `manual_sorting` (Kanban drop).
 * - `app/api/projects/route.ts` / `app/api/projects/[id]/route.ts` — list + single-row updates.
 *
 * Note: Sparse midpoint sorting (`computeManualSortingForDrop`) is described in
 * `app/development/NY-kanban-manual-sorting-persistence.md` if you switch back from integer index persistence.
 */

/**
 * Columns whose card order may have changed after a drop.
 * Same column → one entry; cross-column → source and target (deduped).
 */
export function getAffectedColumnKeys(sourceColumn: string, targetColumn: string): string[] {
  return sourceColumn === targetColumn ? [sourceColumn] : [sourceColumn, targetColumn]
}

/** Kanban placeholder cards use ids like `new-<timestamp>-…` — skip for DB upsert. */
export function isKanbanTempCardId(id: string): boolean {
  return String(id).startsWith('new-')
}

/**
 * Build rows for `PATCH /api/projects/manual-sort` (or equivalent batch `UPDATE`) from **post-drop** grouped data.
 * Only include columns you sync (`colsToSync` from {@link getAffectedColumnKeys}).
 *
 * Each row: `id`, `manual_sorting` (0..n-1 per column when reducer manual mode ran), and `columnKey` set to the column id.
 */
export function buildManualSortUpsertRowsFromGrouped(
  groupedData: Record<string, Record<string, unknown>[]>,
  colsToSync: string[],
  columnKey: string,
  cardKey: string,
  options?: { skipTempIds?: boolean }
): Record<string, string | number>[] {
  const skipTemp = options?.skipTempIds !== false
  const rows: Record<string, string | number>[] = []

  for (const col of colsToSync) {
    const items = groupedData[col] ?? []
    items.forEach((item, index) => {
      const id = String(item[cardKey] ?? '')
      if (!id || (skipTemp && isKanbanTempCardId(id))) return

      const manual = item['manual_sorting']
      const manual_sorting =
        typeof manual === 'number' && Number.isFinite(manual) ? manual : index

      rows.push({
        id,
        [columnKey]: col,
        manual_sorting,
      })
    })
  }

  return rows
}
