import React, { useMemo, useState } from 'react'
import { ProjectBoardTableItem } from '../../config/table-config'
import { Allocation } from '@/lib/types'
import AllocationStatusHeader from './allocation-status-header'
import DistributionSummaryGrid from './distribution-summary-grid'
import DistributionTable from './distribution-table'
import PrimaryButton from '@/components/design/primary-button'

interface DistributionViewContainerProps {
  selectedProject: ProjectBoardTableItem
  preFetchedProjectAllocations: Allocation[]
  onDistributionViewClose: () => void
  onRowClick?: (allocation: Allocation) => void
  onCloseProject?: (projectId: string) => Promise<void>
}

const DistributionViewContainer = ({ selectedProject, preFetchedProjectAllocations, onDistributionViewClose, onRowClick, onCloseProject }: DistributionViewContainerProps) => {
  const [closing, setClosing] = useState(false)

  /**
   * Already been through the closeout flow, i.e. no allocation is still live.
   * Keyed off the allocations rather than `closing_date`, because the importer also
   * sets `closing_date` from the Asana sale date on projects whose investors were
   * never settled — those still need closing.
   */
  const alreadyClosed = useMemo(
    () =>
      preFetchedProjectAllocations.length > 0 &&
      preFetchedProjectAllocations.every(
        (a) => String(a.status ?? '').trim().toLowerCase() === 'inactive',
      ),
    [preFetchedProjectAllocations],
  )

  // Calculate totals from allocations
  const summaryData = useMemo(() => {
    const totalCapitalInvested = preFetchedProjectAllocations.reduce(
      (sum, alloc) => sum + (alloc.allocation_amount || 0),
      0
    )

    const totalInterestAccrued = preFetchedProjectAllocations.reduce(
      (sum, alloc) => sum + (alloc.accrued_interest || 0),
      0
    )

    // Total Amount to Allocate = Total Capital Invested + Total Interest Accrued
    const totalAmountToAllocate = totalCapitalInvested + totalInterestAccrued

    // Get allocation status (use first allocation's status, or 'active' as default)
    const allocationStatus = preFetchedProjectAllocations.length > 0
      ? preFetchedProjectAllocations[0].status || 'active'
      : 'active'

    // Sale date - using project's updated_at or a placeholder (you may need to add sale_date field)
    const saleDate = selectedProject.updated_at || null

    return {
      totalCapitalInvested,
      totalInterestAccrued,
      totalAmountToAllocate,
      allocationStatus,
      saleDate
    }
  }, [preFetchedProjectAllocations, selectedProject])

  return (
    <div className='overflow-y-auto p-4 space-y-6 w-[80vw]'>
      {/* Row 1: Allocation Status */}
      <AllocationStatusHeader status={summaryData.allocationStatus} />

      {/* Row 2: Summary Grid */}
      <DistributionSummaryGrid
        saleDate={summaryData.saleDate}
        totalCapitalInvested={summaryData.totalCapitalInvested}
        totalInterestAccrued={summaryData.totalInterestAccrued}
        totalAmountToAllocate={summaryData.totalAmountToAllocate}
      />

      <div className='w-full h-2'></div>

      {/* Row 3: Distribution Table */}
      <div className='overflow-x-auto'>
        <DistributionTable allocations={preFetchedProjectAllocations} onRowClick={onRowClick} />
      </div>

      {/* Close project button.
          Closing settles allocations, so once none are live there is nothing left to do
          and re-running it would only re-stamp the closing date. The button stays visible
          but disabled, with the reason shown, rather than vanishing — a project filed
          under Closed Properties still shows it, which is what made the two concepts
          look interchangeable. */}
      {onCloseProject && (
        <div className='flex items-center justify-end gap-3 pt-4 border-t border-border'>
          {alreadyClosed && (
            <span className='text-xs text-foreground/60'>
              Already closed — all investor allocations have been settled.
            </span>
          )}
          <PrimaryButton
            onClick={async () => {
              if (!selectedProject?.id) return
              setClosing(true)
              try {
                await onCloseProject(selectedProject.id)
                onDistributionViewClose()
              } finally {
                setClosing(false)
              }
            }}
            disabled={closing || alreadyClosed}
            className='min-w-[120px]'
            buttonClassName='bg-white dark:bg-black text-foreground dark:text-white border border-foreground/10 dark:border-white/10'
          >
            {closing ? 'Closing…' : alreadyClosed ? 'Project closed' : 'Close project'}
          </PrimaryButton>
        </div>
      )}
    </div>
  )
}

export default DistributionViewContainer
