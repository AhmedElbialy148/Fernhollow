/**
 * Action Buttons Component
 * 
 * Purpose: Container for action buttons (Export CSV and Add Distribution)
 * Used in: features/reports-distributions/index.tsx
 * Why: Provides consistent action button layout
 * 
 * Function Index:
 * - ActionButtons: Component that renders export and add distribution buttons
 */

import React from 'react'
import { Save, Plus } from 'lucide-react'
import PrimaryButton from '@/components/design/primary-button'

interface ActionButtonsProps {
  onExportCSV: () => void
  onNewTransaction?: () => void
}

export default function ActionButtons({ onExportCSV, onNewTransaction }: ActionButtonsProps) {
  return (
    <div className="flex flex-row gap-2 items-start w-full lg:w-auto">
      {onNewTransaction && (
        <PrimaryButton
          onClick={onNewTransaction}
          icon={Plus}
          iconPosition="left"
          variant="primary" buttonClassName="whitespace-nowrap"
          size="default"
        >
          New Distribution
        </PrimaryButton>
      )}
      <PrimaryButton
        onClick={onExportCSV}
        icon={Save}
        iconPosition="left"
        variant="primary" buttonClassName="whitespace-nowrap"
        size="default"
      >
        Export CSV
      </PrimaryButton>
    </div>
  )
}
