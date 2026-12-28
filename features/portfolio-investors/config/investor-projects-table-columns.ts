import React from 'react'
import type { SimpleTableColumn } from '@/components/design/simple-table'
import { isCapitalizationDue, resolveInterestBasis } from '@/lib/interest-basis'
import { parseUTCDate, todayUTC } from '@/lib/utils'
import type { Allocation } from '@/lib/types'
import { formatCurrency } from '@/utils/formatters'
import { capitalizeAllFirstLetters } from '@/lib/utils'
import { projectStatusHexColors } from '@/utils/projects/project-status-utils'

/**
 * Whether a compounding note has passed an anniversary and is waiting to be capitalized.
 * Mirrors the eligibility the rebase route enforces, so the action only appears when the
 * server would accept it.
 */
function awaitingCapitalization(row: Allocation): boolean {
  const invDate = parseUTCDate(row.investment_date)
  if (!invDate) return false
  if (String(row.status ?? '').toLowerCase() === 'inactive') return false
  const basis = resolveInterestBasis(row.investment_type, Number(row.interest_rate_percentage) || 0)
  return isCapitalizationDue(basis, invDate, todayUTC())
}

/**
 * @param onReallocate - When supplied, adds a trailing Reallocate action column. Omitted
 *   for read-only viewers, who get the table without it.
 * @param onCapitalize - When supplied, compounding notes past their anniversary also offer
 *   a Capitalize action, which re-bases the position onto the grown principal.
 */
export function getInvestorProjectsTableColumns(
  onReallocate?: (allocation: Allocation) => void,
  onCapitalize?: (allocation: Allocation) => void,
): SimpleTableColumn<Allocation>[] {
  return [
    {
      key: 'project',
      label: 'Project',
      width: '200px',
      badge: {
        label: (row) => row.project?.address ?? `Project ${row.project_id}`,
        resolveColors: (row) => ({
          bg: row.project?.color_bg,
          text: row.project?.color_text,
        }),
        // defaultBg: '#96a6cf',
        // defaultText: '#000000',
      },
    },
    {
      key: 'status_project',
      label: 'Project Status',
      width: '170px',
      badge: {
        label: (row) => {
          const name = row.project?.project_status?.name ?? ''
          return name ? capitalizeAllFirstLetters(name) : 'N/A'
        },
        resolveColors: (row) => {
          const ps = row.project?.project_status
          if (ps?.color_bg && ps?.color_text) {
            return { bg: ps.color_bg, text: ps.color_text }
          }
          const name = ps?.name
          if (!name) return null
          const c = projectStatusHexColors[name.toLowerCase().trim()]
          return c ? { bg: c.bg, text: c.text } : null
        },
        // defaultBg: '#f3f4f6',
        // defaultText: '#1f2937',
      },
    },
    {
      key: 'amount',
      label: 'Amount',
      width: '100px',
      render: (_, row) => formatCurrency(row.allocation_amount),
    },
    {
      key: 'interestRate',
      label: 'Interest Rate',
      width: '130px',
      render: (_, row) =>
        row.interest_rate_percentage != null ? `${row.interest_rate_percentage}%` : 'N/A',
    },
    {
      key: 'method',
      label: 'Method',
      width: '90px',
      render: (_, row) => capitalizeAllFirstLetters(row.investment_method ?? 'N/A'),
    },
    {
      key: 'type',
      label: 'Type',
      width: '90px',
      render: (_, row) => capitalizeAllFirstLetters(row.investment_type ?? 'N/A'),
    },
    {
      key: 'payment_term',
      label: 'Payment Term',
      width: '130px',
      render: (_, row) => capitalizeAllFirstLetters(row.payment_term ?? 'N/A'),
    },
    {
      key: 'status',
      label: 'Allocation Status',
      width: '150px',
      render: (_, row) => capitalizeAllFirstLetters(row.status ?? 'N/A'),
    },
    {
      key: 'accruedInterest',
      label: 'Accrued Interest',
      width: '150px',
      render: (_, row) => formatCurrency(row.accrued_interest_gross ?? row.accrued_interest),
    },
    {
      key: 'distributed',
      label: 'Distributed',
      width: '120px',
      render: (_, row) => formatCurrency(row.distributed_to_date),
    },
    {
      key: 'totalValue',
      label: 'Total Value',
      width: '150px',
      render: (_, row) =>
        // formatCurrency(
        //   row.allocation_amount +
        //     (row.accrued_interest_gross ?? row.accrued_interest ?? 0) -
        //     (row.distributed_to_date ?? 0),
        // ),
        formatCurrency(row.current_investment),
    },
    // Maturity Date is deliberately absent. It moved to the investor's term (P1-2), so a
    // per-allocation column here showed a value nobody edits at this level. The column and
    // API field still exist as an override — reinstate this if per-allocation maturity returns.
    ...(onReallocate || onCapitalize
      ? [
          {
            key: 'actions',
            label: '',
            width: '190px',
            /**
             * `stopPropagation` matters on every button here: SimpleTable puts `onRowClick`
             * on the whole row, so without it the edit slider would open on top of whatever
             * panel the action just opened. Settled allocations offer nothing.
             */
            render: (_: unknown, row: Allocation) => {
              if (String(row.status ?? '').toLowerCase() === 'inactive') return null
              const actions: React.ReactNode[] = []

              if (onCapitalize && awaitingCapitalization(row)) {
                actions.push(
                  React.createElement(
                    'button',
                    {
                      key: 'capitalize',
                      type: 'button',
                      className:
                        'rounded border border-amber-500/50 bg-amber-500/10 px-2 py-1 text-xs ' +
                        'text-foreground/90 hover:bg-amber-500/20 transition-colors',
                      title:
                        'This note has passed its anniversary. Capitalize rolls the accrued ' +
                        'interest into principal, the way AppFolio re-bases a compounded position.',
                      onClick: (e: React.MouseEvent) => {
                        e.stopPropagation()
                        onCapitalize(row)
                      },
                    },
                    'Capitalize',
                  ),
                )
              }

              if (onReallocate) {
                actions.push(
                  React.createElement(
                    'button',
                    {
                      key: 'reallocate',
                      type: 'button',
                      className:
                        'rounded border border-tertiary/40 px-2 py-1 text-xs text-foreground/80 ' +
                        'hover:bg-tertiary/20 transition-colors',
                      title: 'Move this position to another project without closing this one',
                      onClick: (e: React.MouseEvent) => {
                        e.stopPropagation()
                        onReallocate(row)
                      },
                    },
                    'Reallocate',
                  ),
                )
              }

              return React.createElement('div', { className: 'flex gap-1.5' }, actions)
            },
          } satisfies SimpleTableColumn<Allocation>,
        ]
      : []),
  ]
}
