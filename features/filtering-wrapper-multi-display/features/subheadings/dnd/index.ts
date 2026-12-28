/**
 * Subheadings DnD public API
 *
 * Purpose: Re-exports hooks, components, and utils for grouped table drag-and-drop.
 * Used in: `subheadings-container.tsx` and feature consumers.
 */

export * from './types'

export { useSubHeadingsDnd } from './hooks/use-subheadings-dnd'
export type {
  DragEndResult,
  UseSubHeadingsDndReturn,
  UseSubHeadingsDndConfig,
} from './hooks/use-subheadings-dnd'

export { useSubheadingsReducerState, processGroupChange } from './hooks/use-subheadings-state'

export { DragGripIcon } from './components/drag-grip-icon'
export { DraggableRow } from './components/draggable-row'
export { DroppableGroup } from './components/droppable-group'
export { DroppableRowCell } from './components/droppable-row-cell'

export { parseGroupId, isValidGroupId, extractGroupKeyFromDropData } from './utils/parse-group-id'
export { createCellId, parseCellId, findItemPosition } from './utils/position-calculator'
export {
  computeInsertIndexFromPointer,
  getPointerClientYFromDragEvent,
  adjustInsertIndexAfterSameGroupRemoval,
  isSameGroupManualSortNoOp,
} from './utils/insert-index-from-pointer'
export { SUBHEADINGS_DROP_PLACEHOLDER_HEIGHT } from './constants'
