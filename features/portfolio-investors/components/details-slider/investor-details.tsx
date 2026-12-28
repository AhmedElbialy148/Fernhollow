import CollapsibleCard from '@/components/design/CollapsibleCard-sm'
import { FormattedUsPhone } from '@/components/design/formatted-us-phone'
import DetailRow from '@/components/design/slider/detail-row'
import { formatDateOnly } from '@/lib/utils'
import { ChevronDownIcon } from 'lucide-react'
import React from 'react'
import { InvestorTableItem } from '../../config/table-config'

/** Org from GET /api/orgs with members */
interface InvestorOrg {
  id: string
  name: string
  members?: Array<{
    user?: { name: string | null; email: string | null; phone?: string | null; address?: string | null }
  }>
  totalInvested?: number
  projectsCount?: number
  /** Distinct project addresses from the investors-with-facets API */
  projectNames?: string[]
}

interface InvestorDetailsProps {
  selectedInvestor: InvestorTableItem
  selectedOrg: InvestorOrg | null
}

function investorNameToString(
  v: string | { label: string; bg?: string | null; fg?: string | null } | null | undefined
): string | undefined {
  if (v == null || v === '') return undefined
  if (typeof v === 'object' && 'label' in v) return v.label ? String(v.label) : undefined
  return String(v)
}

const InvestorDetails = ({ selectedInvestor, selectedOrg }: InvestorDetailsProps) => {
  if (!selectedInvestor) {
    return null
  }

  const org = selectedOrg
  const firstMember = org?.members?.[0]?.user
  const displayName =
    firstMember?.name ??
    org?.name ??
    investorNameToString(selectedInvestor.name) ??
    'N/A'
  const displayEmail = firstMember?.email ?? selectedInvestor.email ?? 'N/A'
  const phoneRaw = firstMember?.phone ?? selectedInvestor.phone ?? ''
  const phoneStr = phoneRaw == null || phoneRaw === '' ? '' : String(phoneRaw)
  const hasPhone = phoneStr.trim().length > 0
  const displayAddress =
    firstMember?.address?.trim() ||
    (typeof selectedInvestor.address === 'string' ? selectedInvestor.address.trim() : '') ||
    'N/A'
  const displayTotalInvested = org?.totalInvested ? `$${org.totalInvested.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : 'N/A'
  /** Investor-level note expiration. Allocations keep their own per-investment maturity dates. */
  const noteExpirationRaw = (org as { note_expiration_date?: string | null })?.note_expiration_date
    ?? selectedInvestor.noteExpirationDate
  // formatDateOnly, not toLocaleDateString: this is a DATE column, and rendering it in the
  // viewer's timezone showed the previous day anywhere west of Greenwich.
  const displayNoteExpiration = formatDateOnly(noteExpirationRaw) || 'Not set'

  return (
    <CollapsibleCard 
      headerText="Investor Details"
      rightIcon={ChevronDownIcon}
      defaultOpen={true}
      variant="sm"
    >
      <div className="">
        <div className="mt-0">
          <DetailRow label="Name" value={displayName} />
          <DetailRow label="Email" value={displayEmail} />
          <div className="flex items-center justify-between px-3 py-2 hover:bg-foreground/5 transition-colors group">
            <span className="text-sm text-foreground group-hover:text-tertiary">Phone</span>
            <span className="text-sm text-foreground/70 font-normal dark:font-normal dark:font-extralight group-hover:text-tertiary">
              {hasPhone ? (
                <FormattedUsPhone value={phoneStr} className="font-mono" />
              ) : (
                'N/A'
              )}
            </span>
          </div>
          <DetailRow label="Address" value={displayAddress} />
          <DetailRow label="Total Invested" value={displayTotalInvested} />
          <DetailRow label="Note Expiration" value={displayNoteExpiration} />
          <div className="group flex flex-col items-start gap-3 px-3 py-2 transition-colors hover:bg-foreground/5">
            <span className="shrink-0 text-sm text-foreground group-hover:text-tertiary">Projects</span>
            {org?.projectNames && org.projectNames.length > 0 ? (
              <div className="flex flex-wrap w-full min-w-0 gap-1.5">
                {org.projectNames.map((addr, index) => (
                  <span
                    key={`${addr}-${index}`}
                    title={addr}
                    className="TableTextClass inline-flex w-fit min-w-0 shrink-0 items-center justify-start overflow-hidden rounded border border-foreground/10 bg-background/50 px-2 py-0.5 text-xs font-medium text-foreground shadow-sm"
                  >
                    <span className="min-w-0 flex-1 truncate">{addr}</span>
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-sm text-foreground/70">N/A</span>
            )}
          </div>
        </div>
      </div>
    </CollapsibleCard>
  )
}

export default InvestorDetails
