/**
 * Position Calculator Utility
 * 
 * Purpose: Calculates positions and IDs for drag and drop operations
 * Used in: hooks/dnd/use-kanban-dnd.ts, components/dnd/*
 * Why: Centralizes position calculation logic for consistent cell ID format
 * 
 * Function Index:
 * - createCellId: Creates formatted cell ID from column and row
 * - parseCellId: Extracts column and row from cell ID
 * - findItemPosition: Finds item's position in grouped data
 * - calculateDropPosition: Calculates target position for drop
 * 
 * Cell ID Format: "{columnKey}-{rowIndex}"
 * Example: "todo-0", "in-progress-2", "done-5"
 * 
 * Steps:
 * 1. Format cell IDs consistently
 * 2. Parse cell IDs to extract position data
 * 3. Find items in grouped data structure
 * 4. Calculate drop positions with proper validation
 */

import type { DragPosition, DropResult } from '../../types/kanban-types'

//////////////////////////////////
// Create formatted cell ID
//////////////////////////////////

/**
 * Creates formatted cell ID from column key and row index
 * 
 * @param columnKey - Column identifier (e.g., 'todo')
 * @param rowIndex - Row position (0-based)
 * @returns Formatted cell ID (e.g., 'todo-0')
 * 
 * @example
 * createCellId('todo', 0) // Returns: 'todo-0'
 * createCellId('in-progress', 2) // Returns: 'in-progress-2'
 */
export function createCellId(columnKey: string, rowIndex: number): string {
  return `${columnKey}-${rowIndex}`
}

//////////////////////////////////
// Parse cell ID into components
//////////////////////////////////

/**
 * Extracts column key and row index from cell ID
 * 
 * @param cellId - Formatted cell ID (e.g., 'todo-0')
 * @returns Object with columnKey and rowIndex, or null if invalid
 * 
 * @example
 * parseCellId('todo-0') // Returns: { columnKey: 'todo', rowIndex: 0 }
 * parseCellId('in-progress-2') // Returns: { columnKey: 'in-progress', rowIndex: 2 }
 */
export function parseCellId(cellId: string): DragPosition | null {
  // Split by last occurrence of '-' to handle column keys with dashes
  const lastDashIndex = cellId.lastIndexOf('-')
  
  // Validate format
  if (lastDashIndex === -1) {
    console.error(`Invalid cell ID format: ${cellId}`)
    return null
  }
  
  // Extract column key and row index
  const columnKey = cellId.substring(0, lastDashIndex)
  const rowIndexStr = cellId.substring(lastDashIndex + 1)
  
  // Parse row index as number
  const rowIndex = parseInt(rowIndexStr, 10)
  
  // Validate row index is a number
  if (isNaN(rowIndex)) {
    console.error(`Invalid row index in cell ID: ${cellId}`)
    return null
  }
  
  return {
    columnKey,
    rowIndex,
    cellId
  }
}

//////////////////////////////////
// Stable Kanban droppable ids + resolver
//////////////////////////////////

/**
 * Visual row ids (`columnKey-rowIndex`) change when a placeholder row reflows the column.
 * Card cells use stable ids from `itemId`; other targets carry semantic indices in `over.data`.
 * Empty columns may be missing from `groupedData` — treat as `[]` when resolving.
 */
export type KanbanDropKind = 'card' | 'placeholder' | 'ghost' | 'append' | 'empty'

export type KanbanDroppablePayload = {
  kanbanDrop: true
  dropKind: KanbanDropKind
  columnKey: string
  dataRowIndex?: number
  itemId?: string
}

export function createKanbanCardCellId(itemId: string): string {
  return `k-card:${encodeURIComponent(itemId)}`
}

export function createKanbanPlaceholderCellId(
  columnKey: string,
  dataRowIndex: number
): string {
  return `k-ph:${encodeURIComponent(columnKey)}:${dataRowIndex}`
}

export function createKanbanGhostCellId(
  columnKey: string,
  dataRowIndex: number
): string {
  return `k-ghost:${encodeURIComponent(columnKey)}:${dataRowIndex}`
}

export function createKanbanEmptySlotCellId(
  columnKey: string,
  visualSlot: number
): string {
  return `k-empty:${encodeURIComponent(columnKey)}:${visualSlot}`
}

export function createKanbanAppendCellId(columnKey: string): string {
  return `k-append:${encodeURIComponent(columnKey)}`
}

/**
 * Decode stable `k-*` cell ids when `over.data` is missing (e.g. timing on drag end).
 */
export function parseKanbanStableCellId(
  cellId: string,
  groupedData: Record<string, any[]>,
  cardKey: string
): DragPosition | null {
  if (!cellId.startsWith('k-')) return null

  if (cellId.startsWith('k-card:')) {
    const itemId = decodeURIComponent(cellId.slice('k-card:'.length))
    for (const columnKey of Object.keys(groupedData)) {
      const col = groupedData[columnKey] ?? []
      const idx = col.findIndex(
        (item: any) => String(item[cardKey]) === String(itemId)
      )
      if (idx !== -1) {
        return { columnKey, rowIndex: idx, cellId }
      }
    }
    return null
  }

  if (cellId.startsWith('k-append:')) {
    const columnKey = decodeURIComponent(cellId.slice('k-append:'.length))
    const col = groupedData[columnKey] ?? []
    return { columnKey, rowIndex: col.length, cellId }
  }

  if (cellId.startsWith('k-ph:') || cellId.startsWith('k-ghost:')) {
    const prefix = cellId.startsWith('k-ph:') ? 'k-ph:' : 'k-ghost:'
    const rest = cellId.slice(prefix.length)
    const lastColon = rest.lastIndexOf(':')
    if (lastColon === -1) return null
    const columnKey = decodeURIComponent(rest.slice(0, lastColon))
    const rowIndex = parseInt(rest.slice(lastColon + 1), 10)
    if (Number.isNaN(rowIndex)) return null
    return { columnKey, rowIndex, cellId }
  }

  if (cellId.startsWith('k-empty:')) {
    const rest = cellId.slice('k-empty:'.length)
    const lastColon = rest.lastIndexOf(':')
    if (lastColon === -1) return null
    const columnKey = decodeURIComponent(rest.slice(0, lastColon))
    const col = groupedData[columnKey] ?? []
    const rowIndex = col.length === 0 ? 0 : col.length
    return { columnKey, rowIndex, cellId }
  }

  return null
}

/**
 * Maps the active droppable to a data-array row index using `over.data` when present,
 * with stable-id string fallback, then legacy `parseCellId`.
 */
export function resolveKanbanDropPosition(
  over: { id: string | number; data: { current?: unknown } },
  groupedData: Record<string, any[]>,
  cardKey: string
): DragPosition | null {
  const raw = over.data?.current as Partial<KanbanDroppablePayload> | undefined
  if (raw?.kanbanDrop === true && raw.columnKey) {
    const columnKey = raw.columnKey
    const col = groupedData[columnKey] ?? []

    switch (raw.dropKind) {
      case 'card':
        if (raw.itemId != null) {
          const idx = col.findIndex(
            (item: any) => String(item[cardKey]) === String(raw.itemId)
          )
          if (idx !== -1) {
            return {
              columnKey,
              rowIndex: idx,
              cellId: String(over.id),
            }
          }
        }
        break
      case 'placeholder':
      case 'ghost':
        if (typeof raw.dataRowIndex === 'number') {
          return {
            columnKey,
            rowIndex: raw.dataRowIndex,
            cellId: String(over.id),
          }
        }
        break
      case 'append':
        return {
          columnKey,
          rowIndex: col.length,
          cellId: String(over.id),
        }
      case 'empty':
        if (typeof raw.dataRowIndex === 'number') {
          return {
            columnKey,
            rowIndex: raw.dataRowIndex,
            cellId: String(over.id),
          }
        }
        return {
          columnKey,
          rowIndex: col.length,
          cellId: String(over.id),
        }
      default:
        break
    }
  }

  const fromStableId = parseKanbanStableCellId(String(over.id), groupedData, cardKey)
  if (fromStableId) return fromStableId

  return parseCellId(String(over.id))
}

//////////////////////////////////
// Find item position in grouped data
//////////////////////////////////

/**
 * Finds item's current position in grouped data
 * 
 * @param itemId - Unique identifier of item
 * @param groupedData - Grouped data structure
 * @param cardKey - Property name for unique ID
 * @returns Position object or null if not found
 * 
 * @example
 * findItemPosition('task-1', { todo: [{id: 'task-1'}] }, 'id')
 * // Returns: { columnKey: 'todo', rowIndex: 0, cellId: 'todo-0' }
 */
export function findItemPosition<T = any>(
  itemId: string,
  groupedData: Record<string, T[]>,
  cardKey: string
): DragPosition | null {
  // Iterate through each column
  for (const columnKey in groupedData) {
    const columnItems = groupedData[columnKey]
    
    // Find item index in this column
    const rowIndex = columnItems.findIndex(
      (item) => String((item as any)[cardKey]) === String(itemId)
    )
    
    // If found, return position
    if (rowIndex !== -1) {
      return {
        columnKey,
        rowIndex,
        cellId: createCellId(columnKey, rowIndex)
      }
    }
  }
  
  // Item not found
  console.warn(`Item not found: ${itemId}`)
  return null
}

//////////////////////////////////
// Calculate drop position
//////////////////////////////////

/**
 * Calculates valid drop position from cell ID and drag state
 * Handles edge cases like empty columns and boundary validation
 * 
 * @param cellId - Target cell ID
 * @param groupedData - Current grouped data
 * @returns Validated drop position or null if invalid
 * 
 * @example
 * calculateDropPosition('done-2', { done: [{}, {}, {}] })
 * // Returns: { columnKey: 'done', rowIndex: 2, cellId: 'done-2' }
 */
export function calculateDropPosition(
  cellId: string,
  groupedData: Record<string, any[]>
): DragPosition | null {
  // Parse cell ID
  const position = parseCellId(cellId)
  
  if (!position) {
    return null
  }
  
  const { columnKey, rowIndex } = position
  
  // Validate column exists
  if (!groupedData[columnKey]) {
    console.error(`Column not found: ${columnKey}`)
    return null
  }
  
  // Get column items
  const columnItems = groupedData[columnKey]
  
  // Validate row index is within bounds (allow one past end for append)
  const maxIndex = columnItems.length
  if (rowIndex < 0 || rowIndex > maxIndex) {
    console.error(
      `Invalid row index ${rowIndex} for column ${columnKey} (length: ${columnItems.length})`
    )
    return null
  }
  
  return position
}

//////////////////////////////////
// Calculate insert position
//////////////////////////////////

/**
 * Calculates the actual insert position considering the dragged item's current position
 * Adjusts index if dropping in same column after original position
 * 
 * @param source - Source position of dragged item
 * @param target - Target position for drop
 * @returns Adjusted insert position
 * 
 * @example
 * // Moving item down in same column
 * calculateInsertPosition({ columnKey: 'todo', rowIndex: 1 }, { columnKey: 'todo', rowIndex: 3 })
 * // Returns: 2 (because item at index 1 will be removed first)
 */
export function calculateInsertPosition(
  source: DragPosition,
  target: DragPosition
): number {
  // If moving within same column
  if (source.columnKey === target.columnKey) {
    // If moving down, adjust for removal of source item
    if (target.rowIndex > source.rowIndex) {
      return target.rowIndex - 1
    }
  }

  // Otherwise, use target index as-is
  return target.rowIndex
}

/**
 * True when a same-column drop uses the same insert rules as Kanban `DRAG_END` but leaves card order unchanged
 * (e.g. hovering another card’s cell that maps to the current slot). Cross-column always false.
 */
export function isSameColumnKanbanDropNoOp<T>(
  groupedData: Record<string, T[]>,
  cardKey: string,
  sourceColumn: string,
  sourceRow: number,
  targetColumn: string,
  targetRow: number
): boolean {
  if (sourceColumn !== targetColumn) return false

  const items = groupedData[sourceColumn]
  if (!items || sourceRow < 0 || sourceRow >= items.length) return false

  const getId = (item: T) =>
    String((item as Record<string, unknown>)[cardKey] ?? '')

  const idsBefore = items.map(getId)

  const sourcePos: DragPosition = {
    columnKey: sourceColumn,
    rowIndex: sourceRow,
    cellId: createCellId(sourceColumn, sourceRow),
  }
  const targetPos: DragPosition = {
    columnKey: targetColumn,
    rowIndex: targetRow,
    cellId: createCellId(targetColumn, targetRow),
  }

  const working = [...items]
  const dragged = working.splice(sourceRow, 1)[0]
  if (dragged === undefined) return false

  const insertIndex = calculateInsertPosition(sourcePos, targetPos)
  working.splice(insertIndex, 0, dragged)

  const idsAfter = working.map(getId)
  return (
    idsBefore.length === idsAfter.length &&
    idsBefore.every((id, i) => id === idsAfter[i])
  )
}

//////////////////////////////////
// Create drop result
//////////////////////////////////

/**
 * Creates a complete drop result object
 * 
 * @param itemId - ID of dropped item
 * @param source - Source position
 * @param target - Target position
 * @returns Complete drop result
 */
export function createDropResult(
  itemId: string,
  source: DragPosition,
  target: DragPosition
): DropResult {
  return {
    itemId,
    source,
    target
  }
}

