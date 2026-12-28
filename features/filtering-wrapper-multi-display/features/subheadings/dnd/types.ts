/**
 * Subheadings drag-and-drop types
 *
 * Purpose: Interfaces for board reducer, cell IDs, and legacy grouped drop behaviour.
 * Used in: `dnd/hooks/*`, `dnd/components/*`, `subheadings-container.tsx`.
 */

import type { ReactNode } from 'react'

/** Position of a row slot in the grouped grid (Kanban-aligned; `::` in cell IDs). */
export interface SubheadingsDragPosition {
  groupKey: string
  rowIndex: number
  cellId: string
}

/** Context passed to consumers after a successful drop (mirrors KanbanUpdateContext). */
export interface SubheadingsUpdateContext<T = unknown> {
  data: T[]
  groupedData: Record<string, T[]>
  sourceGroup: string
  targetGroup: string
}

/** Legacy overlay / hover state (group-level drops use `overId` = group key). */
export interface SubHeadingsDragState {
  activeId: string | null
  dragSource: DragSource | null
  overId: string | null
}

/** Reducer state when manual row sorting owns `groupedData`. */
export interface SubheadingsBoardState<T = unknown> {
  groupedData: Record<string, T[]>
  activeId: string | null
  dragSource: DragSource | null
  /** Ephemeral drop preview: gap before index `insertIndex` (`length` = append). */
  virtualPlaceholder: {
    groupKey: string
    insertIndex: number
    itemId: string
  } | null
}

export interface DragSource {
  groupKey: string
  rowIndex: number
  itemId: string | number
}

/** Actions for `useSubheadingsReducerState` (per-row cells + reducer-owned groups). */
export type SubheadingsBoardAction =
  | {
      type: 'DRAG_START'
      payload: { itemId: string | number; groupKey: string; rowIndex: number }
    }
  | { type: 'DRAG_OVER'; payload: { groupKey: string; insertIndex: number } }
  /** Hide insertion strip (e.g. pointer over the row being dragged, or left valid targets). */
  | { type: 'CLEAR_VIRTUAL_PLACEHOLDER' }
  | {
      type: 'DRAG_END'
      payload: {
        itemId: string
        targetGroup: string
        /** Gap index in target group before remove (0..length); same-group adjusted in reducer. */
        targetInsertIndex: number
        manualSorting?: boolean
      }
    }
  | { type: 'DRAG_CANCEL' }
  | { type: 'UPDATE_DATA'; payload: { groupedData: Record<string, unknown[]> } }

export interface DraggableRowProps<T = unknown> {
  item: T
  itemId: string | number
  groupKey: string
  rowIndex: number
  children: ReactNode
  isSummaryRow?: boolean
}

export interface DroppableGroupProps {
  groupKey: string
  children: ReactNode
  isExpanded?: boolean
}
