import type { SimpleTableColumn } from '@/components/design/simple-table'
import type { Allocation } from '@/lib/types'
import { AllocationStatusEnum } from '@/lib/constants'
import { formatCurrency } from '@/utils/formatters'
import { capitalizeAllFirstLetters } from '@/lib/utils'

const allocationStatusHex: Record<string, { bg: string; text: string }> = {
  [AllocationStatusEnum.ACTIVE]: { bg: '#dcfce7', text: '#166534' },
  [AllocationStatusEnum.INACTIVE]: { bg: '#fee2e2', text: '#991b1b' },
}

export function getProjectAllocationsTableColumns(): SimpleTableColumn<Allocation>[] {
  return [
    {
      key: 'investor',
      label: 'Investor',
      width: '120px',
      badge: {
        label: (row) => row.investor_org?.name ?? row.investor_org_id,
        resolveColors: (row) => ({
          bg: row.investor_org?.color_bg,
          text: row.investor_org?.color_text,
        }),
        defaultBg: 'hsl(var(--tertiary))',
        defaultText: '#000000',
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
      width: '120px',
      render: (_, row) =>
        row.interest_rate_percentage != null ? `${row.interest_rate_percentage}%` : 'N/A',
    },
    {
      key: 'method',
      label: 'Method',
      width: '100px',
      render: (_, row) => capitalizeAllFirstLetters(row.investment_method ?? 'N/A'),
    },
    {
      key: 'type',
      label: 'Type',
      width: '100px',
      render: (_, row) => capitalizeAllFirstLetters(row.investment_type ?? 'N/A'),
    },
    {
      key: 'status',
      label: 'Status',
      width: '100px',
      badge: {
        label: (row) => capitalizeAllFirstLetters(row.status ?? 'N/A'),
        resolveColors: (row) => {
          const s = row.status?.toLowerCase().trim()
          if (!s) return null
          const c = allocationStatusHex[s]
          return c ? { bg: c.bg, text: c.text } : null
        },
        defaultBg: '#f3f4f6',
      },
    },
    {
      key: 'accruedInterest',
      label: 'Accrued Interest',
      width: '150px',
      render: (_, row) => formatCurrency(row.accrued_interest),
    },
    {
      key: 'distributed',
      label: 'Distributed',
      width: '120px',
      render: (_, row) => formatCurrency(row.distributed_to_date),
    },
    // Maturity Date is deliberately absent. It moved to the investor's term (P1-2), so a
    // per-allocation column here showed a value nobody edits at this level. The column and
    // API field still exist as an override — reinstate this if per-allocation maturity returns.
  ]
}
