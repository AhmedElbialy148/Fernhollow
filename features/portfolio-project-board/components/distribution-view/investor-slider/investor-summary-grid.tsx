import React from 'react'
import { formatCurrency } from '@/utils/formatters'

interface InvestorSummaryGridProps {
  paidToDate: number | null
  amountDue: number
  totalAvailableBalance: number
}

const InvestorSummaryGrid = ({
  paidToDate,
  amountDue,
  totalAvailableBalance
}: InvestorSummaryGridProps) => {
  return (
    <div className="grid grid-cols-3 gap-2">
      <div className="bg-foreground/5 dark:bg-black bg-white rounded-md p-3 flex flex-col gap-1">
        <span className="text-xs text-foreground/50 dark:font-light">Paid to Date</span>
        <span className="text-sm text-foreground font-normal dark:font-light mt-auto">{paidToDate != null ? formatCurrency(paidToDate) : '—'}</span>
      </div>
      <div className="bg-foreground/5 dark:bg-black bg-white rounded-md p-3 flex flex-col gap-1">
        <span className="text-xs text-foreground/50 dark:font-light">Amount (yet to be paid)</span>
        <span className="text-sm text-foreground font-normal dark:font-light mt-auto">{formatCurrency(amountDue)}</span>
      </div>
      <div className="bg-foreground/5 dark:bg-black bg-white rounded-md p-3 flex flex-col gap-1">
        <span className="text-xs text-foreground/50 dark:font-light">Total Available for Action</span>
        <span className="text-sm text-foreground font-normal dark:font-light mt-auto">{formatCurrency(totalAvailableBalance)}</span>
      </div>
    </div>
  )
}

export default InvestorSummaryGrid
