'use client'

import React from 'react'
import { AlertTriangle } from 'lucide-react'
import type { ProjectBoardTableItem } from '../config/table-config'
import { formatDate, formatDateOnly, formatPercentage } from '@/utils/formatters'

const ADDRESS_BADGE_DEFAULT_BG = '#96a6cf'
/** Theme token, not black: the address renders as plain text on the card background. */
const ADDRESS_BADGE_DEFAULT_FG = 'hsl(var(--foreground))'

function addressLabel(addr: ProjectBoardTableItem['address']): string {
  if (!addr) return 'No address'
  if (typeof addr === 'object' && addr !== null && 'label' in addr && addr.label) {
    return String(addr.label)
  }
  return String(addr)
}

/**
 * Kanban card for project board — address badge, leverage, purchase closing, last updated.
 * Matches `KanbanContainer` cardTemplate shape: `{ data; onAction? }`. Clicks are handled by the draggable wrapper.
 */
export default function KanbanProjectCard({
  data,
}: {
  data: ProjectBoardTableItem | Record<string, unknown>
  onAction?: (action: string) => void
}) {
  const row = data as ProjectBoardTableItem
  const addr = row.address
  const badgeBg =
    typeof addr === 'object' && addr !== null && addr.bg?.trim?.()
      ? addr.bg
      : ADDRESS_BADGE_DEFAULT_BG
  const badgeFg =
    typeof addr === 'object' && addr !== null && addr.fg?.trim?.()
      ? addr.fg
      : ADDRESS_BADGE_DEFAULT_FG
  const label = addressLabel(addr)

  const valueClass =
    'text-sm text-foreground/70 font-normal dark:font-extralight'
  const titleClass = 'text-xs font-semibold text-tertiary'

  return (
    <div
      className="w-full overflow-hidden rounded-lg border border-border/50 shadow-sm
        bg-background/80 dark:bg-tertiary/10 hover:bg-background dark:hover:bg-tertiary/20
        text-tertiary backdrop-blur-sm
        transition-all duration-300 ease-in-out"
    >
      <div
        className="w-full border-b border-border/50 px-3 py-2.5"
        style={{ backgroundColor: badgeBg, color: badgeFg }}
        title={label}
      >
        <span className="block w-full truncate text-xs font-semibold">{label}</span>
      </div>

      {/* Filed under Closed Properties but the closeout flow never ran, so investors
          still hold live allocations on a sold deal. Flagged rather than blocked —
          filing the property before reallocating the capital is a normal step. */}
      {row.needs_closeout ? (
        <div
          className="flex items-center gap-1.5 border-b border-amber-500/30 bg-amber-500/15 px-3 py-1.5"
          title="This project is filed under Closed Properties but its investors still have active allocations. Run Close Project to distribute or reallocate their capital."
        >
          <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="truncate text-[11px] font-medium text-amber-700 dark:text-amber-300">
            Needs closeout
          </span>
        </div>
      ) : null}

      <div className="space-y-2.5 px-3 py-3">
        <div>
          <div className={titleClass}>Leverage percentage</div>
          <div className={valueClass}>{formatPercentage(row.leverage_percentage)}</div>
        </div>
        <div>
          <div className={titleClass}>Purchase closing date</div>
          <div className={valueClass}>{formatDateOnly(row.purchase_closing_date)}</div>
        </div>
        <div>
          <div className={titleClass}>Last updated</div>
          <div className={valueClass}>{formatDate(row.updated_at)}</div>
        </div>
      </div>
    </div>
  )
}
