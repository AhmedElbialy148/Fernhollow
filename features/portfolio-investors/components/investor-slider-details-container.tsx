import React from 'react'
import { InvestorTableItem } from '../config/table-config'
import type { Allocation } from '@/lib/types'
import type { InvestorJourneyItem } from '../types'
import InvestorDetails from './details-slider/investor-details'
import InvestorProjects from './details-slider/investor-projects'
import InvestorJourney from './details-slider/investor-journey'
import type { InvestorSliderExtendedLayout } from '../types/investor-slider-extended-layout'

/** Org from GET /api/orgs with members, totalInvested, projectsCount */
interface InvestorOrg {
  id: string
  name: string
  org_types: string[]
  members?: Array<{
    user?: {
      id: string
      name: string | null
      email: string | null
      phone?: string | null
      address?: string | null
    };
    role?: { key: string };
  }>
  totalInvested?: number
  projectsCount?: number
  projectNames?: string[]
}

interface InvestorSliderDetailsContainerProps {
  selectedInvestor: InvestorTableItem | null
  selectedOrg: InvestorOrg | null
  allocations: Allocation[]
  allocationsLoading?: boolean
  investorJourneyData: InvestorJourneyItem[]
  extendedLayout: InvestorSliderExtendedLayout
  onAllocationClick?: (allocation: Allocation) => void
  /** Passed through to the allocation rows; absent for read-only viewers. */
  onReallocate?: (allocation: Allocation) => void
  /** Capitalize a compounding note that has passed its anniversary. */
  onCapitalize?: (allocation: Allocation) => void
}

const InvestorSliderDetailsContainer = ({
  selectedInvestor,
  selectedOrg,
  allocations,
  allocationsLoading,
  investorJourneyData,
  extendedLayout,
  onAllocationClick,
  onReallocate,
  onCapitalize,
}: InvestorSliderDetailsContainerProps) => {
  if (!selectedInvestor) {
    return null
  }

  return (
    <div className='space-y-4 w-full p-4'>
      {/* Investor Details */}
      <InvestorDetails selectedInvestor={selectedInvestor} selectedOrg={selectedOrg} />

      {/* Investor Projects: allocations passed from parent */}
      <InvestorProjects
        allocations={allocations}
        allocationsLoading={allocationsLoading}
        onAllocationClick={onAllocationClick}
        onReallocate={onReallocate}
        onCapitalize={onCapitalize}
        extendedLayout={extendedLayout}
      />

      {/* Investor Journey: built from allocations + transactions + org */}
      {investorJourneyData.length > 0 && (
        <InvestorJourney
          selectedInvestor={selectedInvestor}
          investorJourneyData={investorJourneyData}
          extendedLayout={extendedLayout}
        />
      )}
    </div>
  )
}

export default InvestorSliderDetailsContainer
