'use client'

import React from 'react'
import LoadingValue from '@/components/loading-value'

export interface SimpleTableColumn<T = any> {
  key: string
  label: string
  /** CSS grid track size (e.g. `200px`) — used directly in `grid-template-columns`. */
  width: string
  /** Optional custom render. If not provided, row[column.key] is rendered. */
  render?: (value: unknown, row: T) => React.ReactNode
  /** Optional badge: pill with colors from row paths or resolveColors. */
  badge?: {
    bgKey?: string
    textKey?: string
    resolveColors?: (row: T) => { bg?: string | null; text?: string | null } | null | undefined
    label?: string | ((row: T) => string)
    defaultBg?: string
    defaultText?: string
    defaultLabel?: string
  }
}

function readRowPath(row: unknown, path: string): unknown {
  if (!path.includes('.')) return (row as Record<string, unknown> | null | undefined)?.[path]
  return path.split('.').reduce<unknown>(
    (o, k) => (o != null && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
    row
  )
}

interface SimpleTableProps<T = any> {
  columns: SimpleTableColumn<T>[]
  data: T[]
  getRowKey: (row: T) => string
  /** Optional: custom cell content; overrides column.render and default row[column.key] */
  getCellContent?: (row: T, columnKey: string) => React.ReactNode
  onRowClick?: (row: T) => void
  emptyMessage?: string
  className?: string
  /** Show loading skeleton rows when true */
  loading?: boolean
}

function SimpleTable<T = any>({
  columns,
  data,
  getRowKey,
  getCellContent,
  onRowClick,
  emptyMessage = 'No data',
  className = '',
  loading = false,
}: SimpleTableProps<T>) {
  const getDisplay = (row: T, column: SimpleTableColumn<T>): React.ReactNode => {
    if (column.badge) {
      const b = column.badge
      let bgRaw: string | undefined
      let textRaw: string | undefined

      if (b.resolveColors) {
        const r = b.resolveColors(row)
        if (r?.bg != null && String(r.bg).trim()) bgRaw = String(r.bg).trim()
        if (r?.text != null && String(r.text).trim()) textRaw = String(r.text).trim()
      }
      if (!bgRaw && b.bgKey) {
        const v = readRowPath(row, b.bgKey)
        if (v != null && String(v).trim()) bgRaw = String(v).trim()
      }
      if (!textRaw && b.textKey) {
        const v = readRowPath(row, b.textKey)
        if (v != null && String(v).trim()) textRaw = String(v).trim()
      }

      const bg = bgRaw || b.defaultBg || 'transparent'
      // Falls back to the theme token, not black: with `bg === 'transparent'` the label is
      // plain text on the page background, and a hardcoded black is illegible in dark mode.
      const fg = textRaw || b.defaultText || null
      const hasProvided = Boolean(bgRaw) || Boolean(textRaw)
      const rowName = (row as any)?.name as string | undefined
      const label =
        typeof b.label === 'function'
          ? b.label(row)
          : b.label ?? (rowName ? String(rowName) : hasProvided ? 'Custom' : b.defaultLabel ?? 'Default')

      // A configured colour is honoured verbatim; only the absent case follows the theme.
      const isDefaultFg = !fg || fg === '#000000' || fg === '#111827'

      // 'transparent' sentinel = render plain text without the pill background/border.
      if (bg === 'transparent') {
        return (
          <span
            className={`inline-flex min-w-0 max-w-full items-center text-xs font-medium${
              isDefaultFg ? ' text-foreground' : ''
            }`}
            style={isDefaultFg ? undefined : { color: fg }}
          >
            <span className="min-w-0 truncate">{label}</span>
          </span>
        )
      }

      return (
        <span
          className="inline-flex min-w-0 max-w-full items-center rounded-full border border-foreground/10 px-3 py-1 text-xs font-medium"
          style={{ backgroundColor: bg, color: fg ?? undefined }}
        >
          <span className="min-w-0 truncate">{label}</span>
        </span>
      )
    }

    if (getCellContent) {
      const node = getCellContent(row, column.key)
      if (node !== undefined && node !== null) return node
    }
    if (column.render) {
      const value = (row as Record<string, unknown>)[column.key]
      return column.render(value, row)
    }
    const value = (row as Record<string, unknown>)[column.key]
    if (value === undefined || value === null) return ''
    return String(value)
  }

  const getCellTitle = (row: T, column: SimpleTableColumn<T>): string => {
    if (column.badge) {
      const l = column.badge.label
      if (typeof l === 'function') return String(l(row))
      if (l != null) return String(l)
      return String((row as any)?.name ?? column.badge.defaultLabel ?? '')
    }
    const node = getDisplay(row, column)
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    return ''
  }

  /** Same grid tracks on header and every row — column `width` values are used as-is. */
  const gridTemplateColumns = columns.map((c) => c.width).join(' ')

  return (
    <div className={`w-full overflow-x-auto p-2 ${className}`}>
      {/*
        Single inner width context (min-w-full w-max) so header and every row grid
        share the same width for alignment.
      */}
      <div className="min-w-full w-max">
        {/* Table Header */}
        <div
          className="grid w-full items-center sticky top-0 z-10 border border-border/50 bg-[#f1f1f1] dark:bg-[#131313]"
          style={{ gridTemplateColumns }}
        >
          {columns.map((column) => (
            <div
              key={column.key}
              className="relative flex min-w-0 items-center py-2 px-4 text-xs font-semibold text-tertiary uppercase tracking-wider truncate"
            >
              {column.label}
            </div>
          ))}
        </div>

        {loading ? (
          Array.from({ length: 5 }).map((_, index) => (
            <div
              key={`loading-${index}`}
              className="grid w-full items-stretch group border-b border-l border-r border-tertiary/10 bg-tertiary/5"
              style={{ gridTemplateColumns }}
            >
              {columns.map((column) => (
                <div
                  key={column.key}
                  className="flex min-w-0 overflow-hidden px-4 py-2 items-center"
                >
                  <LoadingValue className="w-full h-4" />
                </div>
              ))}
            </div>
          ))
        ) : data.length === 0 ? (
          <div className="min-w-full border-b border-l border-r border-tertiary/10 px-3 py-6 text-center text-sm text-muted-foreground">
            {emptyMessage}
          </div>
        ) : (
          data.map((row) => (
            <div
              key={getRowKey(row)}
              className={`grid w-full items-stretch group border-b border-l border-r border-tertiary/10 bg-tertiary/5 ${
                onRowClick ? 'cursor-pointer dark:hover:bg-neutral-800 hover:bg-neutral-200' : ''
              }`}
              style={{ gridTemplateColumns }}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((column) => (
                <div
                  key={column.key}
                  className={`flex min-w-0 items-center overflow-hidden px-4 py-2 text-sm text-foreground/70 font-medium dark:font-light ${
                    column.badge ? '' : 'text-ellipsis whitespace-nowrap'
                  }`}
                  title={getCellTitle(row, column)}
                >
                  {getDisplay(row, column)}
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export default SimpleTable
