import React from 'react'
import type { Allocation } from '@/lib/types'
import { ProjectBoardTableItem } from '../config/table-config'
import type { ProjectSliderExtendedLayout } from '../types/project-slider-extended-layout'
import ProjectDetails from './details-slider/project-details'
import ProjectAllocations from './details-slider/project-allocations'

interface ProjectSliderDetailsContainerProps {
  selectedProject: ProjectBoardTableItem | null
  projectAllocations: Allocation[]
  projectAllocationsLoading: boolean
  projectAllocationsError: string | null
  extendedLayout: ProjectSliderExtendedLayout
  onProjectAllocationRowClick?: (allocation: Allocation) => void
}

const ProjectSliderDetailsContainer = ({
  selectedProject,
  projectAllocations,
  projectAllocationsLoading,
  projectAllocationsError,
  extendedLayout,
  onProjectAllocationRowClick,
}: ProjectSliderDetailsContainerProps) => {
  if (!selectedProject) {
    return null
  }

  return (
    <div className='space-y-4 p-4'>
      <ProjectDetails selectedProject={selectedProject} />

      <ProjectAllocations
        selectedProject={selectedProject}
        allocations={projectAllocations}
        allocationsLoading={projectAllocationsLoading}
        allocationsError={projectAllocationsError}
        extendedLayout={extendedLayout}
        onAllocationRowClick={onProjectAllocationRowClick}
      />
    </div>
  )
}

export default ProjectSliderDetailsContainer
