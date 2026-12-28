'use client'

import React, { useState, useEffect } from 'react'
import { ProjectBoardTableItem } from '../../config/table-config'
import { Allocation } from '@/lib/types'
import { useAllocations } from '@/hooks'
import { buildQueryParams } from '@/lib/utils'
import InstructionsModalListings from '@/components/design/InstructionsModalListings'
import DistributionViewContainer from './distribution-view-container'
import InvestorDetailSlider from './investor-detail-slider'
import InvestorDetailSliderContent from './investor-slider'
import { FolderSymlink, Info } from 'lucide-react'

interface DistributionRow {
  id: string
  rowType: 'distribution' | 'transaction'
  paidToDate: number | null
  amount: number
}

interface DistributionViewWrapperProps {
  isOpen: boolean
  onClose: () => void
  selectedProject: ProjectBoardTableItem | null
}

const DistributionViewWrapper = ({
  isOpen,
  onClose,
  selectedProject
}: DistributionViewWrapperProps) => {
  const { getAll } = useAllocations()
  const [allocations, setAllocations] = useState<Allocation[]>([])
  const [isSliderOpen, setIsSliderOpen] = useState(false)
  const [selectedAllocation, setSelectedAllocation] = useState<Allocation | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (!isOpen || !selectedProject?.id) {
      setAllocations([])
      return
    }
    let cancelled = false
    const projectId = selectedProject.id
    Promise.all([
      getAll({ projectIds: [projectId], limit: 100 }),
      fetch(`/api/allocations/distributions?${buildQueryParams({ projectIds: [projectId], limit: 500 })}`).then((r) => r.json())
    ]).then(([allocRes, distRes]) => {
      if (cancelled) return
      const allocList = allocRes?.data ?? []
      const distData = (distRes?.data ?? []) as DistributionRow[]
      const distByAllocId = distData
        .filter((row) => row.rowType === 'distribution')
        .reduce<Record<string, { paidToDate: number | null; amount: number }>>((acc, row) => {
          acc[row.id] = { paidToDate: row.paidToDate, amount: row.amount }
          return acc
        }, {})
      const merged = allocList.map((a) => {
        const d = distByAllocId[a.id]
        return {
          ...a,
          paidToDate: d?.paidToDate ?? null,
          amountDue: d?.amount ?? 0
        }
      })
      setAllocations(merged)
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only refetch when modal/project or refreshKey changes
  }, [isOpen, selectedProject?.id, refreshKey])

  if (!isOpen || !selectedProject) {
    return null
  }

  const handleRowClick = (allocation: Allocation) => {
    const amountDue = allocation.amountDue ?? 0
    if (amountDue <= 0) return
    setSelectedAllocation(allocation)
    setIsSliderOpen(true)
  }

  const handleSliderClose = () => {
    setIsSliderOpen(false)
    setSelectedAllocation(null)
  }

  const handleCloseProject = async (projectId: string) => {
    const res = await fetch(`/api/projects/${projectId}/close`, { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error ?? 'Failed to close project')
  }

  return (
    <>
      <InstructionsModalListings
        setShowInstructionsModal={onClose}
        showInstructionsModal={isOpen}
        headerText="Project Closeout – Distribution & Reallocation"
        descriptionText={`Project: ${selectedProject.address}`}
        icon={<FolderSymlink className="w-full h-full text-tertiary/20" />}
        height='h-[100vh] lg:h-[80vh]'
      >
        <div className="w-full overflow-x-hidden">
          <div className='mt-2 w-full h-fit flex flex-row gap-2 items-center justify-start text-xs text-blue-900/70 dark:text-blue-300/50'>
            <Info className="w-3 h-3" />
            <p>Disclaimer: this will set the project's status to Sold if not already set</p>
          </div>

          <DistributionViewContainer
            selectedProject={selectedProject}
            preFetchedProjectAllocations={allocations}
            onDistributionViewClose={onClose}
            onRowClick={handleRowClick}
            onCloseProject={handleCloseProject}
          />

          {/* Investor Detail Slider */}
          <InvestorDetailSlider
            isOpen={isSliderOpen}
            onClose={handleSliderClose}
            investorName={selectedAllocation?.investor_org?.name || (selectedAllocation ? `Investor ${selectedAllocation.investor_org_id}` : undefined)}
          >
            <InvestorDetailSliderContent
              selectedAllocation={selectedAllocation}
              currentProjectId={selectedProject.id}
              onSuccess={() => {
                setRefreshKey((k) => k + 1)
                handleSliderClose()
              }}
            />
          </InvestorDetailSlider>
        </div>
      </InstructionsModalListings>
    </>
  )
}

export default DistributionViewWrapper
