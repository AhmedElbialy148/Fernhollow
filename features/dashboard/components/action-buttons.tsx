/**
 * Dashboard Action Buttons Component
 * 
 * Purpose: Container for dashboard header action buttons (PDF export)
 * Used in: features/dashboard/index.tsx
 * Why: Provides consistent action button layout
 */

import React from 'react'
import { Download } from 'lucide-react'
import PrimaryButton from '@/components/design/primary-button'

interface ActionButtonsProps {
  onExportPDF: () => void
  exportDisabled?: boolean
}

export default function ActionButtons({ 
  onExportPDF,
  exportDisabled,
}: ActionButtonsProps) {
  return (
    <div className="hidden md:flex md:flex-wrap md:justify-end gap-2 w-full lg:w-auto relative">
      <PrimaryButton
        onClick={onExportPDF}
        disabled={exportDisabled}
        className="cursor-pointer transition-all duration-200 mt-2 lg:mt-0"
        variant="primary" buttonClassName="whitespace-nowrap"
        size="default"
        icon={Download}
        iconPosition="right"
        title="Print the dashboard or save it as a PDF"
      >
        Export as PDF
      </PrimaryButton>
    </div>
  )
}
