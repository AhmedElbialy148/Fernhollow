'use client'

import React from 'react'
import SimpleTable from '@/components/design/simple-table'
import type { Allocation } from '@/lib/types'
import { Loader2 } from 'lucide-react'
import { getInvestorProjectsTableColumns } from '../../config/investor-projects-table-columns'

interface InvestorAllocationsExtendedProps {
  allocations: Allocation[]
  allocationsLoading?: boolean
  onAllocationClick?: (allocation: Allocation) => void
  /** When supplied, each live row gets a Reallocate action. */
  onReallocate?: (allocation: Allocation) => void
  /** Capitalize a compounding note that has passed its anniversary. */
  onCapitalize?: (allocation: Allocation) => void
}


export default function InvestorAllocationsExtended({
  allocations,
  allocationsLoading,
  onAllocationClick,
  onReallocate,
  onCapitalize,
}: InvestorAllocationsExtendedProps) {
  // Before the early return below — hooks cannot sit after a conditional return.
  // Rebuilt when the handler changes so the Reallocate column appears/disappears with
  // the caller's permission to use it.
  const columns = React.useMemo(() => getInvestorProjectsTableColumns(onReallocate, onCapitalize), [onReallocate, onCapitalize])

  if (allocationsLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground text-sm">
        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        <span>Loading allocations…</span>
      </div>
    )
  }

  if (allocations.length === 0) {
    return <p className="text-muted-foreground text-sm p-3 text-center">No allocations.</p>
  }

  return (
    <div className="p-3 w-full min-w-0 overflow-x-auto">
      <SimpleTable<Allocation>
        columns={columns}
        data={allocations}
        getRowKey={(row) => row.id}
        onRowClick={onAllocationClick}
      />
    </div>
  )
}
