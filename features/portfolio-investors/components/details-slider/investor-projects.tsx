'use client'

import React from 'react'
import CollapsibleCard from '@/components/design/CollapsibleCard-sm'
import SimpleTable from '@/components/design/simple-table'
import { ChevronDownIcon, Loader2 } from 'lucide-react'
import type { Allocation } from '@/lib/types'
import type { InvestorSliderExtendedLayout } from '../../types/investor-slider-extended-layout'
import PrimaryButton from '@/components/design/primary-button'
import { getInvestorProjectsTableColumns } from '../../config/investor-projects-table-columns'

interface InvestorProjectsProps {
  allocations: Allocation[]
  allocationsLoading?: boolean
  onAllocationClick?: (allocation: Allocation) => void
  /** When supplied, each live row gets a Reallocate action. */
  onReallocate?: (allocation: Allocation) => void
  /** Capitalize a compounding note that has passed its anniversary. */
  onCapitalize?: (allocation: Allocation) => void
  extendedLayout: InvestorSliderExtendedLayout
}


const InvestorProjects = ({
  allocations,
  allocationsLoading,
  onAllocationClick,
  onReallocate,
  onCapitalize,
  extendedLayout,
}: InvestorProjectsProps) => {
  // Rebuilt when the handler changes so the Reallocate column appears/disappears with
  // the caller's permission to use it.
  const columns = React.useMemo(() => getInvestorProjectsTableColumns(onReallocate, onCapitalize), [onReallocate, onCapitalize])
  const isAllocationsExpanded = extendedLayout.active === 'allocations'
  const showExpandButton = !allocationsLoading && allocations.length > 0

  return (
    <CollapsibleCard
      headerText="Investor Projects"
      rightIcon={ChevronDownIcon}
      defaultOpen={true}
      variant="sm"
    >
      {showExpandButton && (
        <PrimaryButton
          title="View all projects"
          onClick={() => extendedLayout.toggle('allocations')}
          size="sm"
          className={`hidden lg:block border border-foreground/10 w-fit mx-auto mt-1 rounded-md 
      hover:bg-tertiary/30 group transition-all duration-500 ${isAllocationsExpanded ? 'mb-2' : ''}`}
        >
          <span
            className={`${isAllocationsExpanded ? 'text-tertiary' : 'text-foreground'} group-hover:text-tertiary transition-all duration-500`}
          >
            {isAllocationsExpanded ? 'Minimize view' : 'Expand view'}
          </span>
        </PrimaryButton>
      )}

      <div className={isAllocationsExpanded ? 'hidden' : 'block'}>
        {allocationsLoading ? (
          <div className="flex items-center justify-center gap-2 py-4 text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>Loading allocations…</span>
          </div>
        ) : allocations.length === 0 ? (
          <p className="text-muted-foreground text-sm p-2 text-center">No allocations.</p>
        ) : (
          <SimpleTable<Allocation>
            columns={columns}
            data={allocations}
            getRowKey={(row) => row.id}
            onRowClick={onAllocationClick}
          />
        )}
      </div>
    </CollapsibleCard>
  )
}

export default InvestorProjects
