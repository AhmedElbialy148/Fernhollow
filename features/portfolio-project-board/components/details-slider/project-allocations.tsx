'use client'

import React from 'react'
import CollapsibleCard from '@/components/design/CollapsibleCard-sm'
import SimpleTable from '@/components/design/simple-table'
import { ChevronDownIcon, Loader2 } from 'lucide-react'
import type { Allocation } from '@/lib/types'
import { ProjectBoardTableItem } from '../../config/table-config'
import type { ProjectSliderExtendedLayout } from '../../types/project-slider-extended-layout'
import PrimaryButton from '@/components/design/primary-button'
import { getProjectAllocationsTableColumns } from '../../config/project-allocations-table-columns'

const columns = getProjectAllocationsTableColumns()

interface ProjectAllocationsProps {
  selectedProject: ProjectBoardTableItem
  allocations: Allocation[]
  allocationsLoading: boolean
  allocationsError: string | null
  extendedLayout: ProjectSliderExtendedLayout
  onAllocationRowClick?: (allocation: Allocation) => void
}

const ProjectAllocations = ({
  selectedProject,
  allocations,
  allocationsLoading,
  allocationsError,
  extendedLayout,
  onAllocationRowClick,
}: ProjectAllocationsProps) => {
  if (!selectedProject?.id) return null

  const isExpanded = extendedLayout.active === 'allocations'
  const showExpandButton = !allocationsLoading && allocations.length > 0

  return (
    <CollapsibleCard
      headerText="Project Investors"
      rightIcon={ChevronDownIcon}
      defaultOpen={true}
      variant="sm"
    >
      {showExpandButton && (
        <PrimaryButton
          title="View all investors"
          onClick={() => extendedLayout.toggle('allocations')}
          size="sm"
          className={`hidden lg:block border border-foreground/10 w-fit mx-auto mt-1 rounded-md 
      hover:bg-tertiary/30 group transition-all duration-500 ${isExpanded ? 'mb-2' : ''}`}
        >
          <span
            className={`${isExpanded ? 'text-tertiary' : 'text-foreground'} group-hover:text-tertiary transition-all duration-500`}
          >
            {isExpanded ? 'Minimize view' : 'Expand view'}
          </span>
        </PrimaryButton>
      )}

      <div className={isExpanded ? 'hidden' : 'block'}>
        {allocationsLoading ? (
          <div className="flex items-center justify-center gap-2 px-3 py-4 text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>Loading allocations…</span>
          </div>
        ) : allocationsError ? (
          <div className="px-3 py-4 text-sm text-destructive">{allocationsError}</div>
        ) : allocations.length === 0 ? (
          <div className="px-3 py-4 text-sm text-muted-foreground">No allocations for this project.</div>
        ) : (
          <SimpleTable<Allocation>
            columns={columns}
            data={allocations}
            getRowKey={(row) => row.id}
            onRowClick={onAllocationRowClick}
          />
        )}
      </div>
    </CollapsibleCard>
  )
}

export default ProjectAllocations
