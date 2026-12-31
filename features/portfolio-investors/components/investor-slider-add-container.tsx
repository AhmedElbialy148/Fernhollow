'use client'

import React, { useRef, useState } from 'react'
import { FormattedUsPhoneInput } from '@/components/design/formatted-us-phone-input'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { Check } from 'lucide-react'
import { useOrgs, useAllocations, useEntityPickers } from '@/hooks'
import { ConfigurationCreateInstructionsModal } from '@/features/admin-configuration/components/configuration-create-modal'
import { OrgTypeEnum } from '@/lib/constants'
import { formatDDMMYYYY } from '@/lib/utils'
import AllocationFormSection, { AllocationDraft } from './allocation-form-section'

interface InvestorSliderAddContainerProps {
  onSuccess?: () => void
  onCancel?: () => void
}

export default function InvestorSliderAddContainer({ onSuccess, onCancel }: InvestorSliderAddContainerProps) {
  const orgsHook = useOrgs()
  const allocationsHook = useAllocations()
  const { companies: companyPicker, openCreateModal, createModal } = useEntityPickers()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [allocationDrafts, setAllocationDrafts] = useState<AllocationDraft[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Set once the investor is saved, so that a retry after failed allocations does not create it again. */
  const createdOrgId = useRef<string | null>(null)

  const handleSubmit = async () => {
    setError(null)
    if (!name.trim()) { setError('Name is required.'); return }
    if (!email.trim()) { setError('Email is required.'); return }

    for (let i = 0; i < allocationDrafts.length; i++) {
      const a = allocationDrafts[i]
      if (!a.company_id) { setError(`Allocation ${i + 1}: Company is required.`); return }
      if (!a.project_id) { setError(`Allocation ${i + 1}: Project is required.`); return }
      if (!a.allocation_amount) { setError(`Allocation ${i + 1}: Amount is required.`); return }
      if (!a.interest_rate_percentage) { setError(`Allocation ${i + 1}: Interest rate is required.`); return }
    }

    setSubmitting(true)
    try {
      if (!createdOrgId.current) {
        const org = await orgsHook.create({
          name: name.trim(),
          org_types: [OrgTypeEnum.INVESTOR],
          adminName: name.trim(),
          adminEmail: email.trim(),
          adminPhone: phone || undefined,
        })
        if (!org) {
          setError(orgsHook.error ?? 'Failed to create investor.')
          return
        }
        createdOrgId.current = org.id
      }
      const investorOrgId = createdOrgId.current

      if (allocationDrafts.length > 0) {
        const payloads = allocationDrafts.map((draft) => ({
          investor_org_id: investorOrgId,
          project_id: draft.project_id,
          company_id: draft.company_id || undefined,
          allocation_amount: Number(draft.allocation_amount),
          interest_rate_percentage: Number(draft.interest_rate_percentage),
          investment_method: draft.investment_method,
          investment_type: draft.investment_type,
          profit_split_percentage: draft.profit_split_percentage ? Number(draft.profit_split_percentage) : undefined,
          payment_term: draft.payment_term,
          note_maturity_date: draft.note_maturity_date
            ? formatDDMMYYYY(draft.note_maturity_date)
            : undefined,
          investment_date: draft.investment_date
            ? formatDDMMYYYY(draft.investment_date)
            : undefined,
        }))
        const allocResult = await allocationsHook.createBulk(payloads)
        if (allocResult === null) {
          setError(`The investor was saved, but the allocations were not: ${allocationsHook.error ?? 'unknown error'}. Press Create again to retry them.`)
          return
        }
      }

      onSuccess?.()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
    <div className="space-y-4">
      <div className="flex gap-2 justify-end sticky top-1 bg-background/70 backdrop-blur-lg z-10 p-2">
        {onCancel && (
          <PrimaryButton
            onClick={onCancel}
            variant="secondary"
            size="sm"
          >
            Cancel
          </PrimaryButton>
        )}
        <PrimaryButton
          onClick={handleSubmit}
          disabled={submitting}
          variant="primary"
          size="sm"
          icon={Check}
          iconPosition="right"
        >
          {submitting ? 'Creating…' : 'Create Investor'}
        </PrimaryButton>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2 px-4">{error}</div>
      )}

      <div className="space-y-4 p-4 pt-0">
      <GlassInput
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Enter investor name"
        label="Name"
        type="text"
        theme="dark"
        size="sm"
        labelPosition="top"
        required={false}
      />
      <GlassInput
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Enter email"
        label="Email"
        type="email"
        theme="dark"
        size="sm"
        labelPosition="top"
        required={false}
      />
      <div className="flex gap-2 flex-col mb-2 items-start">
        <label className="block text-xs text-foreground/60">Phone (optional)</label>
        <div className="relative w-full">
          <FormattedUsPhoneInput
            value={phone}
            onChange={setPhone}
            placeholder="415-555-9876"
            aria-label="Phone (optional)"
            className="w-full px-3 py-3 text-sm rounded-sm bg-transparent dark:bg-[rgba(255,255,255,0.025)] border border-foreground/10 text-foreground placeholder-foreground/30 shadow-sm focus:outline-none focus:border-tertiary focus:ring-1 focus:ring-tertiary/50 transition-all"
          />
        </div>
      </div>

      {/* Allocations */}
      <div className="border-t border-foreground/10 pt-4">
        <AllocationFormSection
          allocations={allocationDrafts}
          onChange={setAllocationDrafts}
          companyItems={companyPicker.items}
          onRequestCreateCompany={(q) => openCreateModal('companies', q)}
          isCompanyNew={companyPicker.isItemNew}
        />
      </div>
      </div>
    </div>

    <ConfigurationCreateInstructionsModal
      showModal={createModal.open}
      setShowModal={createModal.setOpen}
      mode={createModal.mode}
      initialName={createModal.initialName}
      onSuccess={createModal.onSuccess}
      onEntityCreated={createModal.onEntityCreated}
    />
    </>
  )
}
