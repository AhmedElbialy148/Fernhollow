import React from 'react'
import { InvestorTableItem } from '../../config/table-config'
import type { InvestorJourneyItem } from '../../types'
import type { InvestorSliderExtendedLayout } from '../../types/investor-slider-extended-layout'
import CollapsibleCard from '@/components/design/CollapsibleCard-sm'
import { ChevronDownIcon, MapPin } from 'lucide-react'
import { InvestorJourneyRow } from './investor-journey-row'
import PrimaryButton from '@/components/design/primary-button'

interface InvestorJourneyProps {
  selectedInvestor: InvestorTableItem | null
  investorJourneyData: InvestorJourneyItem[]
  extendedLayout: InvestorSliderExtendedLayout
}

const InvestorJourney = ({ selectedInvestor, investorJourneyData, extendedLayout }: InvestorJourneyProps) => {
  if (!selectedInvestor || !investorJourneyData || investorJourneyData.length === 0) {
    return null
  }

  const isJourneyExpanded = extendedLayout.active === 'journey'

  const handleViewAll = () => {
    extendedLayout.toggle('journey')
  }

  return (
    <CollapsibleCard 
      headerText="Investor Journey"
      leftIcon={MapPin}
      rightIcon={ChevronDownIcon}
      defaultOpen={true}
      variant="sm"
    >

      <PrimaryButton title="View All" onClick={handleViewAll} size="sm" 
      className={`hidden lg:block border border-foreground/10 w-fit mx-auto mt-1 rounded-md 
      hover:bg-tertiary/30 group transition-all duration-500 ${isJourneyExpanded ? 'mb-2' : ''}`}>
        <span className={`${isJourneyExpanded ? 'text-tertiary' : 'text-foreground'} group-hover:text-tertiary transition-all duration-500`}>{isJourneyExpanded ? 'Minimize view' : 'Expand view'}</span>
      </PrimaryButton>
            
      <div className={`p-3 space-y-0 ${isJourneyExpanded ? 'hidden' : 'block'}`}>
        {investorJourneyData.map((item, index) => (
          <InvestorJourneyRow key={index} item={item} variant="sm" />
        ))}
      </div>
    
    </CollapsibleCard>
  )
}

export default InvestorJourney
