'use client'

import React from 'react'
import SimpleTable from '@/components/design/simple-table'
import type { Allocation } from '@/lib/types'
import { Loader2 } from 'lucide-react'
import { getProjectAllocationsTableColumns } from '../../config/project-allocations-table-columns'

const columns = getProjectAllocationsTableColumns()

interface ProjectAllocationsExtendedProps {
  allocations: Allocation[]
  allocationsLoading: boolean
  onRowClick?: (row: Allocation) => void
}

export default function ProjectAllocationsExtended({
  allocations,
  allocationsLoading,
  onRowClick,
}: ProjectAllocationsExtendedProps) {
  if (allocationsLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground text-sm">
        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        <span>Loading allocations…</span>
      </div>
    )
  }

  if (allocations.length === 0) {
    return (
      <p className="text-muted-foreground text-sm p-3 text-center">No allocations for this project.</p>
    )
  }

  return (
    <div className="w-full min-w-0 overflow-x-auto p-2">
      <SimpleTable<Allocation>
        columns={columns}
        data={allocations}
        getRowKey={(row) => row.id}
        onRowClick={onRowClick}
      />
    </div>
  )
}
