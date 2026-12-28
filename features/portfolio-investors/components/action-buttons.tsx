/**
 * Action Buttons Component
 * 
 * Purpose: Container for action buttons (Export CSV and Add Project)
 * Used in: features/portfolio-project-board/index.tsx
 * Why: Provides consistent action button layout
 * 
 * Function Index:
 * - ActionButtons: Component that renders export and add project buttons
 */

import React from 'react'
import { Save, Plus } from 'lucide-react'
import PrimaryButton from '@/components/design/primary-button'

interface ActionButtonsProps {
  onExportCSV: () => void
  onAddInvestor?: () => void
  /** Disables the export button and shows progress while the file is being generated. */
  isExporting?: boolean
}

export default function ActionButtons({ onExportCSV, onAddInvestor, isExporting = false }: ActionButtonsProps) {
  return (
    <div className="flex flex-row gap-2">
      <PrimaryButton
        onClick={onExportCSV}
        disabled={isExporting}
        icon={Save}
        iconPosition="left"
        variant="primary" buttonClassName="whitespace-nowrap"
        size="default"
      >
        {isExporting ? 'Exporting…' : 'Export CSV'}
      </PrimaryButton>
      
      {onAddInvestor && (
        <PrimaryButton
          onClick={onAddInvestor}
          icon={Plus}
          iconPosition="left"
          variant="primary" buttonClassName="whitespace-nowrap"
          size="default"
        >
          Add investor
        </PrimaryButton>
      )}
    </div>
  )
}
