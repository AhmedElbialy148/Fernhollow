import CollapsibleCard from '@/components/design/CollapsibleCard-sm'
import DetailRow from '@/components/design/slider/detail-row'
import BadgeDetailRow from '@/components/design/slider/badge-detail-row'
import { ChevronDownIcon } from 'lucide-react'
import React from 'react'
import { ProjectBoardTableItem } from '../../config/table-config'
import { formatCurrency, formatDate, formatDateOnly, formatPercentage } from '@/utils/formatters'
import { projectStatusHexColors } from '@/utils/projects/project-status-utils'
import { capitalizeAllFirstLetters } from '@/lib/utils'
import ColorRowField from '@/components/design/slider/ColorRowField'

const ProjectDetails = ({ selectedProject }: { selectedProject: ProjectBoardTableItem }) => {

    if (!selectedProject) {
        return null
    }

    return (
    <CollapsibleCard 
    headerText="Project Details"
    rightIcon={ChevronDownIcon}
    defaultOpen={true}
    variant="sm"
  >
    <div className="">
      {/* Project Information */}
      <div className="mt-0">
        <h3 className="text-xs font-semibold text-tertiary uppercase tracking-wider px-3 py-2
        border-b border-foreground/10">Project Information</h3>
        <DetailRow label="Address" value={typeof selectedProject.address === 'object' ? selectedProject.address?.label : selectedProject.address} />
        <BadgeDetailRow label="Owner" value={selectedProject.owner} />
        <BadgeDetailRow label="Title Company" value={selectedProject.titleCompany} />
        {selectedProject.lender_org && (
          <BadgeDetailRow
            label="Lender"
            value={{
              label: selectedProject.lender_org.name,
              bg: selectedProject.lender_org.color_bg,
              fg: selectedProject.lender_org.color_text,
            }}
          />
        )}
        {selectedProject.realtor_org && (
          <BadgeDetailRow
            label="Realtor"
            value={{
              label: selectedProject.realtor_org.name,
              bg: selectedProject.realtor_org.color_bg,
              fg: selectedProject.realtor_org.color_text,
            }}
          />
        )}
        {selectedProject.contractor_org && (
          <BadgeDetailRow
            label="Contractor"
            value={{
              label: selectedProject.contractor_org.name,
              bg: selectedProject.contractor_org.color_bg,
              fg: selectedProject.contractor_org.color_text,
            }}
          />
        )}
        <BadgeDetailRow
          label="Status"
          value={(() => {
            const name = selectedProject.project_status?.name ?? ''
            const hex = projectStatusHexColors[name.toLowerCase().trim()]
            return {
              label: name ? capitalizeAllFirstLetters(name) : 'N/A',
              bg: selectedProject.project_status?.color_bg ?? hex?.bg,
              fg: selectedProject.project_status?.color_text ?? hex?.text,
            }
          })()}
        />
      </div>

      {/* Purchase & sale */}
      <div className="mt-4">
        <h3 className="text-xs font-semibold text-tertiary uppercase tracking-wider px-3 py-2
        border-b border-foreground/10">Purchase & sale</h3>
        <DetailRow label="Purchase Price" value={formatCurrency(selectedProject.purchase_price)} />
        <DetailRow label="Purchase Closing Date" value={formatDateOnly(selectedProject.purchase_closing_date)} />
        <DetailRow label="Sale Date" value={formatDateOnly(selectedProject.sale_date)} />
      </div>

      {/* Financials */}
      <div className="mt-4">
        <h3 className="text-xs font-semibold text-tertiary uppercase tracking-wider px-3 py-2
        border-b border-foreground/10">Financials</h3>
        <DetailRow label="Rehab Budget" value={formatCurrency(selectedProject.rehab_budget)} />
        <DetailRow label="After Repair Value" value={formatCurrency(selectedProject.after_repair_value)} />
        <DetailRow label="Loan Amount" value={formatCurrency(selectedProject.mortgage_amount)} />
        <DetailRow label="Monthly Mortgage Payment" value={formatCurrency(selectedProject.monthly_mortgage_payment)} />
        <DetailRow label="Total Cost" value={formatCurrency(selectedProject.total_cost)} />
        <DetailRow label="Equity" value={formatCurrency(selectedProject.equity)} />
      </div>

      {/* Investor Details */}
      <div className="mt-4">
        <h3 className="text-xs font-semibold text-tertiary uppercase tracking-wider px-3 py-2
        border-b border-foreground/10">Investor Details</h3>
        <DetailRow label="Investor Current Value" value={formatCurrency(selectedProject.investor_current_value)} />
        <DetailRow label="Investor Capital" value={formatCurrency(selectedProject.investor_capital)} />
        <DetailRow label="Leverage Percentage" value={formatPercentage(selectedProject.leverage_percentage)} />
      </div>

      {/* Metadata */}
      <div className="mt-4">
        <h3 className="text-xs font-semibold text-tertiary uppercase tracking-wider px-3 py-2
        border-b border-foreground/10">Metadata</h3>
        <DetailRow label="Created At" value={formatDate(selectedProject.created_at)} />
        <DetailRow label="Updated At" value={formatDate(selectedProject.updated_at)} />
        <ColorRowField label="Color" bg={selectedProject.color_bg as any} text={selectedProject.color_text as any} />
      </div>
    </div>
  </CollapsibleCard>
  )
}

export default ProjectDetails
