'use client'

import { badgeTextColor } from '@/components/design/colored-badge'
import React, { useCallback, useMemo, useState } from 'react'
import { FilteringWrapper } from '@/features/filtering-wrapper-multi-display/filtering-wrapper'
import type { TableColumn } from '@/features/filtering-wrapper-multi-display/types'
import type { SubheadingsUpdateContext } from '@/features/filtering-wrapper-multi-display/features/subheadings/dnd'
import type { ProjectStatus } from '@/lib/types'
import { useProjectStatuses } from '@/hooks'
import { capitalizeAllFirstLetters } from '@/lib/utils'

/** Synthetic group key for single-bucket subheadings + `listView` (not persisted). */
export const ADMIN_PROJECT_STATUS_BUCKET = '__admin_ps__'

export type AdminProjectStatusRow = ProjectStatus & {
  [ADMIN_PROJECT_STATUS_BUCKET]: typeof ADMIN_PROJECT_STATUS_BUCKET
  manual_sorting: number
  /** Set in `mapToRows` so `cellRenderer` can read bg + text (it only gets one `value`). */
  colorBadge: { bg: string; text: string }
  /**
   * Same trick as `colorBadge`: `cellRenderer` receives only the cell value, never the row,
   * so the id has to travel with the value for the checkbox to know what it is toggling.
   */
  includeInArv: { id: string; value: boolean }
}

/** Tooltip wording — the label says ARV but the flag drives every portfolio total. */
const INCLUDE_IN_ARV_HINT =
  'Counts this status toward the portfolio totals — Total ARV, Total Equity and Total Investor Capital — on the project board and dashboard.'

function mapToRows(statuses: ProjectStatus[]): AdminProjectStatusRow[] {
  const sorted = [...statuses].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)
  )
  return sorted.map((s, i) => ({
    ...s,
    [ADMIN_PROJECT_STATUS_BUCKET]: ADMIN_PROJECT_STATUS_BUCKET,
    manual_sorting: i,
    colorBadge: {
      bg: s.color_bg && String(s.color_bg).trim() ? String(s.color_bg) : '#e5e7eb',
      text: s.color_text && String(s.color_text).trim() ? String(s.color_text) : '#111827',
    },
    includeInArv: { id: s.id, value: s.include_in_arv !== false },
  }))
}

/**
 * Columns are built per-render rather than declared at module scope because the
 * "Include in ARV" cell needs the toggle handler, and `cellRenderer` has no other way
 * to reach component state.
 */
function buildColumns(
  onToggleIncludeInArv: (id: string, next: boolean) => void,
  savingIds: string[],
): TableColumn<AdminProjectStatusRow>[] {
  return [
  {
    key: 'name',
    name: 'Name',
    sortable: false,
    filterable: false,
    // width: '240px',
    minWidth: '180px',
    formatter: (v) => (v == null ? '' : capitalizeAllFirstLetters(String(v))),
  },
  // {
  //   key: 'sort_order',
  //   name: 'Order',
  //   sortable: true,
  //   // width: '88px',
  //   minWidth: '72px',
  // },
  {
    key: 'includeInArv',
    name: 'Include in ARV',
    sortable: false,
    filterable: false,
    width: '140px',
    minWidth: '120px',
    formatter: (v) => {
      const c = v as AdminProjectStatusRow['includeInArv'] | undefined
      return c?.value ? 'Yes' : 'No'
    },
    cellRenderer: (v) => {
      const c = v as AdminProjectStatusRow['includeInArv'] | undefined
      if (!c) return null
      const saving = savingIds.includes(c.id)
      return React.createElement(
        'span',
        {
          className: 'flex w-full items-center justify-center',
          title: INCLUDE_IN_ARV_HINT,
        },
        React.createElement('input', {
          type: 'checkbox',
          checked: c.value,
          disabled: saving,
          'aria-label': 'Include in ARV',
          className: 'h-4 w-4 cursor-pointer accent-tertiary disabled:opacity-50',
          // The row's onRowClick opens the details slider; without this the checkbox
          // would toggle and immediately open the panel on top of it.
          onClick: (e: React.MouseEvent) => e.stopPropagation(),
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
            e.stopPropagation()
            onToggleIncludeInArv(c.id, e.target.checked)
          },
        }),
      )
    },
  },
  {
    key: 'is_default',
    name: 'Default',
    sortable: false,
    filterable: false,
    width: '96px',
    minWidth: '80px',
    cellRenderer: (v) =>
      React.createElement(
        'span',
        {
          className:
            'flex w-full items-center justify-center text-sm text-foreground/90',
        },
        v ? '✅' : ''
      ),
  },
  {
    key: 'colorBadge',
    name: 'Color',
    width: '160px',
    filterable: false,
    minWidth: '120px',
    formatter: (v) => {
      const b = v as AdminProjectStatusRow['colorBadge'] | undefined
      return b ? `${b.bg} / ${b.text}` : ''
    },
    cellRenderer: (v) => {
      const b = v as AdminProjectStatusRow['colorBadge'] | undefined
      const bg = b?.bg ?? '#e5e7eb'
      const fg = b?.text ?? '#111827'
      return React.createElement(
        'span',
        {
          className:
            'inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border border-foreground/10',
          style: { backgroundColor: bg, color: badgeTextColor(bg, fg) },
        },
        'Badge'
      )
    },
  },
  ]
}

const filterConfig = {
  hideTopLevelFiltering: true,
  hideTopLevelSearch: true,
  hideTopLevelFilterSorting: true,
  initialPaginationMode: false,
  itemsPerPage: 500,
  hidePaginationSwitch: true,
  showPill: false,
  showIndependentDateFilter: false,
  usePagination: false,
} as const

interface AdminProjectStatusesPanelProps {
  statuses: ProjectStatus[]
  loading: boolean
  onRowClick: (row: AdminProjectStatusRow) => void
  onRefresh: () => void | Promise<void>
}

export function AdminProjectStatusesPanel({
  statuses,
  loading,
  onRowClick,
  onRefresh,
}: AdminProjectStatusesPanelProps) {
  const statusesHook = useProjectStatuses()
  const [reorderingIds, setReorderingIds] = useState<string[]>([])
  const [savingArvIds, setSavingArvIds] = useState<string[]>([])
  /**
   * Optimistic overrides keyed by status id, so the checkbox responds immediately instead
   * of waiting for the round-trip and the parent refetch. Cleared once `statuses` arrives
   * carrying the saved value; reverted in place if the save fails.
   */
  const [pendingArv, setPendingArv] = useState<Record<string, boolean>>({})

  const tableData = useMemo(() => {
    const rows = mapToRows(statuses)
    if (Object.keys(pendingArv).length === 0) return rows
    return rows.map((r) =>
      r.id in pendingArv
        ? { ...r, include_in_arv: pendingArv[r.id], includeInArv: { id: r.id, value: pendingArv[r.id] } }
        : r,
    )
  }, [statuses, pendingArv])

  const handleToggleIncludeInArv = useCallback(
    async (id: string, next: boolean) => {
      setPendingArv((prev) => ({ ...prev, [id]: next }))
      setSavingArvIds((prev) => [...prev, id])
      try {
        const updated = await statusesHook.update(id, { include_in_arv: next })
        if (!updated) {
          // Save failed — drop the override so the row snaps back to the stored value.
          setPendingArv((prev) => {
            const rest = { ...prev }
            delete rest[id]
            return rest
          })
          return
        }
        await Promise.resolve(onRefresh())
        setPendingArv((prev) => {
          const rest = { ...prev }
          delete rest[id]
          return rest
        })
      } finally {
        setSavingArvIds((prev) => prev.filter((x) => x !== id))
      }
    },
    [statusesHook, onRefresh],
  )

  const columns = useMemo(
    () => buildColumns(handleToggleIncludeInArv, savingArvIds),
    [handleToggleIncludeInArv, savingArvIds],
  )

  const handleSubheadingsPersist = useCallback(
    async (ctx: SubheadingsUpdateContext<AdminProjectStatusRow>) => {
      const ordered = ctx.groupedData[ADMIN_PROJECT_STATUS_BUCKET] ?? []
      const orderedIds = ordered.map((r) => r.id)
      if (orderedIds.length === 0) return
      setReorderingIds(orderedIds)
      try {
        const ok = await statusesHook.reorder(orderedIds)
        if (ok) await Promise.resolve(onRefresh())
      } finally {
        setReorderingIds([])
      }
    },
    [statusesHook, onRefresh]
  )

  const subheadingsConfig = useMemo(
    () => ({
      columnKey: ADMIN_PROJECT_STATUS_BUCKET,
      groups: [{ key: ADMIN_PROJECT_STATUS_BUCKET, label: 'Statuses' }],
      listView: true as const,
      manualSorting: true as const,
      idKey: 'id',
      loadingItemIds: reorderingIds,
      onSubheadingsItemUpdate: handleSubheadingsPersist,
    }),
    [handleSubheadingsPersist, reorderingIds]
  )

  return (
    <div className="flex flex-col flex-1 min-h-[420px] h-[min(78vh,720px)] w-full">
      <FilteringWrapper<AdminProjectStatusRow>
        key="admin-project-statuses"
        data={tableData}
        columns={columns}
        onRowClick={(row) => onRowClick(row)}
        filterConfig={filterConfig}
        tableConfig={{
          loading,
          dynamicRowHeight: false,
          rowHeight: 44,
          minRowHeight: 44,
          loadingStateShimmer: true,
          emptyMessage: 'No project statuses.',
          actionMode: 'inline',
        }}
        subheadingsConfig={subheadingsConfig}
        forceSubheadingsView
      />
    </div>
  )
}
