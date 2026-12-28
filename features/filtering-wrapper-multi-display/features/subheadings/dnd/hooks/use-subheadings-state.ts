/**
 * Subheadings board state (manual sort)
 *
 * Purpose: `useReducer` owns `groupedData`; `DRAG_END` splices rows, reindexes `manual_sorting`, calls `onItemUpdate`.
 * Used in: `subheadings-container.tsx` when `manualSorting` is true.
 * Legacy cross-group moves without per-row drops still use {@link processGroupChange}.
 */

import { useReducer, useMemo, useEffect } from 'react'
import type React from 'react'
import type {
  SubheadingsBoardState,
  SubheadingsBoardAction,
  SubheadingsUpdateContext,
} from '../types'
import {
  adjustInsertIndexAfterSameGroupRemoval,
  isSameGroupManualSortNoOp,
} from '../utils/insert-index-from-pointer'

//////////////////////////////////
// Flatten grouped columns to a single array (order not guaranteed across groups)
//////////////////////////////////

function flattenGroupedData<T>(grouped: Record<string, T[]>): T[] {
  return Object.values(grouped).flat()
}

//////////////////////////////////
// Reducer: mirrors Kanban column move semantics for subheading groups
//////////////////////////////////

function subheadingsBoardReducer<T>(
  state: SubheadingsBoardState<T>,
  action: SubheadingsBoardAction,
  groupByKey: string,
  idKey: string,
  onItemUpdate?: (context: SubheadingsUpdateContext<T>) => void | Promise<void>
): SubheadingsBoardState<T> {
  switch (action.type) {
    case 'DRAG_START': {
      const { itemId, groupKey, rowIndex } = action.payload
      return {
        ...state,
        activeId: String(itemId),
        dragSource: { itemId, groupKey, rowIndex },
        virtualPlaceholder: null,
      }
    }

    case 'DRAG_OVER': {
      const { groupKey, insertIndex } = action.payload
      if (
        state.virtualPlaceholder &&
        state.virtualPlaceholder.groupKey === groupKey &&
        state.virtualPlaceholder.insertIndex === insertIndex
      ) {
        return state
      }
      return {
        ...state,
        virtualPlaceholder: {
          groupKey,
          insertIndex,
          itemId: state.activeId || '',
        },
      }
    }

    case 'CLEAR_VIRTUAL_PLACEHOLDER':
      if (state.virtualPlaceholder === null) return state
      return { ...state, virtualPlaceholder: null }

    case 'DRAG_END': {
      const { targetGroup, targetInsertIndex: rawInsert, manualSorting } =
        action.payload

      if (!state.dragSource) {
        return {
          ...state,
          activeId: null,
          dragSource: null,
          virtualPlaceholder: null,
        }
      }

      const sourceGroup = state.dragSource.groupKey
      const sourceRow = state.dragSource.rowIndex
      const sourceItems = state.groupedData[sourceGroup]
      const draggedItem = sourceItems?.[sourceRow]

      if (!draggedItem) {
        return {
          ...state,
          activeId: null,
          dragSource: null,
          virtualPlaceholder: null,
        }
      }

      if (
        isSameGroupManualSortNoOp(
          state.groupedData,
          idKey,
          sourceGroup,
          sourceRow,
          targetGroup,
          rawInsert
        )
      ) {
        return {
          ...state,
          activeId: null,
          dragSource: null,
          virtualPlaceholder: null,
        }
      }

      const newGroupedData = { ...state.groupedData }
      newGroupedData[sourceGroup] = [...(state.groupedData[sourceGroup] ?? [])]
      newGroupedData[sourceGroup].splice(sourceRow, 1)

      if (!newGroupedData[targetGroup]) {
        newGroupedData[targetGroup] = []
      } else {
        newGroupedData[targetGroup] = [...newGroupedData[targetGroup]]
      }

      let insertIndex = rawInsert
      if (sourceGroup === targetGroup) {
        insertIndex = adjustInsertIndexAfterSameGroupRemoval(rawInsert, sourceRow)
      }

      const targetLen = newGroupedData[targetGroup].length
      insertIndex = Math.max(0, Math.min(insertIndex, targetLen))

      newGroupedData[targetGroup].splice(insertIndex, 0, draggedItem)

      const updatedItem = {
        ...draggedItem,
        [groupByKey]: targetGroup,
      } as T
      newGroupedData[targetGroup][insertIndex] = updatedItem

      if (manualSorting) {
        newGroupedData[sourceGroup].forEach((item, i) => {
          ;(item as Record<string, unknown>).manual_sorting = i
        })
        newGroupedData[targetGroup].forEach((item, i) => {
          ;(item as Record<string, unknown>).manual_sorting = i
        })
      }

      // Defer onItemUpdate with queueMicrotask: the reducer must finish before parent code runs.
      // If we invoked onItemUpdate synchronously here, a parent `async` handler would execute its
      // synchronous prelude (often setState for loading IDs) before its first `await`, while
      // React is still processing this SubHeadings update — triggering "Cannot update a component
      // while rendering a different component". Same pattern as use-kanban-state.ts DRAG_END.
      if (onItemUpdate) {
        const ctx: SubheadingsUpdateContext<T> = {
          data: flattenGroupedData(newGroupedData),
          groupedData: newGroupedData,
          sourceGroup,
          targetGroup,
        }
        queueMicrotask(() => {
          Promise.resolve(onItemUpdate(ctx)).catch((err) => {
            console.error('Subheadings onItemUpdate error:', err)
          })
        })
      }

      return {
        ...state,
        groupedData: newGroupedData,
        activeId: null,
        dragSource: null,
        virtualPlaceholder: null,
      }
    }

    case 'DRAG_CANCEL':
      return {
        ...state,
        activeId: null,
        dragSource: null,
        virtualPlaceholder: null,
      }

    case 'UPDATE_DATA':
      return {
        ...state,
        groupedData: action.payload.groupedData as Record<string, T[]>,
      }

    default:
      return state
  }
}

/**
 * Hook: reducer-backed grouped data + drag phase state for manual sort mode.
 */
export function useSubheadingsReducerState<T>(
  initialGroupedData: Record<string, T[]>,
  groupByKey: string,
  isManualOnChangeRef: React.MutableRefObject<boolean> | undefined,
  onItemUpdate?: (context: SubheadingsUpdateContext<T>) => void | Promise<void>,
  idKey = 'id'
) {
  const reducerWithCallback = useMemo(
    () => (state: SubheadingsBoardState<T>, action: SubheadingsBoardAction) =>
      subheadingsBoardReducer(state, action, groupByKey, idKey, onItemUpdate),
    [groupByKey, idKey, onItemUpdate]
  )

  const initialState: SubheadingsBoardState<T> = useMemo(
    () => ({
      groupedData: initialGroupedData,
      activeId: null,
      dragSource: null,
      virtualPlaceholder: null,
    }),
    [initialGroupedData]
  )

  const [state, dispatch] = useReducer(reducerWithCallback, initialState)

  useEffect(() => {
    if (isManualOnChangeRef?.current) {
      isManualOnChangeRef.current = false
      return
    }
    dispatch({
      type: 'UPDATE_DATA',
      payload: { groupedData: initialGroupedData as Record<string, unknown[]> },
    })
  }, [initialGroupedData, isManualOnChangeRef])

  return { state, dispatch }
}

/**
 * Legacy: update flat `data` when an item’s group field changes (whole-group droppable).
 */
export function processGroupChange<T extends Record<string, unknown>>(
  data: T[],
  itemId: string | number,
  targetGroupKey: string,
  groupByKey: string
): T[] {
  const itemIndex = data.findIndex((item) => {
    return (
      item.id === itemId ||
      item._id === itemId ||
      String(item.id) === String(itemId) ||
      String(item._id) === String(itemId)
    )
  })

  if (itemIndex === -1) {
    console.error('Subheadings processGroupChange: item not found', itemId)
    return data
  }

  const updatedItem = {
    ...data[itemIndex],
    [groupByKey]: targetGroupKey,
  }

  const updatedData = [...data]
  updatedData[itemIndex] = updatedItem
  return updatedData
}
