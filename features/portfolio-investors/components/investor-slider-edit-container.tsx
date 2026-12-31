'use client'

import React, { useState, useEffect, useRef } from 'react'
import { InvestorTableItem } from '../config/table-config'
import type { Allocation } from '@/lib/types'
import { FormattedUsPhoneInput } from '@/components/design/formatted-us-phone-input'
import GlassInput from '@/components/design/glass-input'
import MaturityTermPicker from '@/components/design/maturity-term-picker'
import PrimaryButton from '@/components/design/primary-button'
import { parseRawUsPhoneDigits } from '@/utils/phone-formatters/parse-raw-us-phone'
import { Check, X } from 'lucide-react'
import { useAllocations, useEntityPickers, useOrgs, useUsers } from '@/hooks'
import { ConfigurationCreateInstructionsModal } from '@/features/admin-configuration/components/configuration-create-modal'
import { formatDDMMYYYY } from '@/lib/utils'
import AllocationFormSection, { AllocationDraft } from './allocation-form-section'

interface InvestorSliderEditContainerProps {
  selectedInvestor: InvestorTableItem | null
  selectedOrg: {
    id: string
    members?: Array<{
      user?: { id?: string; email?: string | null; phone?: string | null; name?: string | null }
    }>
  } | null
  /** Allocations from the details view; when provided, they are shown as "Existing" and updated via bulk update on Apply */
  initialAllocations?: Allocation[]
  onSuccess?: () => void
  /** Leaves edit mode without saving. Replaces the old header back-arrow. */
  onCancel?: () => void
}

function allocationToDraft(a: Allocation): AllocationDraft {
  const toDateInput = (s: string | null | undefined) => (s ? String(s).slice(0, 10) : '')
  return {
    id: a.id,
    company_id: a.company_id ?? a.project?.company_id ?? '',
    project_id: a.project_id,
    allocation_amount: String(a.allocation_amount),
    interest_rate_percentage: String(a.interest_rate_percentage),
    investment_method: a.investment_method ?? '',
    investment_type: a.investment_type ?? '',
    profit_split_percentage: a.profit_split_percentage != null ? String(a.profit_split_percentage) : '',
    payment_term: a.payment_term ?? '',
    note_maturity_date: toDateInput(a.note_maturity_date),
    investment_date: toDateInput(a.investment_date),
  }
}

const InvestorSliderEditContainer = ({ selectedInvestor, selectedOrg, initialAllocations, onSuccess, onCancel }: InvestorSliderEditContainerProps) => {
  const allocationsHook = useAllocations()
  const orgsHook = useOrgs()
  const usersHook = useUsers()
  const { companies: companyPicker, openCreateModal, createModal } = useEntityPickers()

  const [name, setName] = useState(
    typeof selectedInvestor?.name === 'object' && selectedInvestor?.name !== null
      ? selectedInvestor.name.label
      : (selectedInvestor?.name ?? '')
  )
  // The investing entity, separate from its contact person above. One contact can front several.
  const [entityName, setEntityName] = useState(() => selectedInvestor?.entityName ?? '')
  const [email, setEmail] = useState(() => String(selectedInvestor?.email ?? ''))
  // `<input type="date">` needs a bare YYYY-MM-DD; the API may hand back a full timestamp.
  // The investor list does not include this date, so it loads separately (null until then).
  const [investmentDate, setInvestmentDate] = useState<string | null>(null)
  const [noteExpirationDate, setNoteExpirationDate] = useState(() =>
    String(selectedInvestor?.noteExpirationDate ?? '').slice(0, 10),
  )
  const [phone, setPhone] = useState(() =>
    parseRawUsPhoneDigits(String(selectedInvestor?.phone ?? '')),
  )
  const [allocationDrafts, setAllocationDrafts] = useState<AllocationDraft[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const prevOrgIdRef = useRef<string | null>(null)
  const prevAllocationsLengthRef = useRef(0)

  useEffect(() => {
    if (!selectedInvestor) return
    const member = selectedOrg?.members?.[0]?.user
    setName(
      typeof selectedInvestor.name === 'object' && selectedInvestor.name !== null
        ? selectedInvestor.name.label
        : (selectedInvestor.name ?? member?.name ?? ''),
    )
    setEmail(String(selectedInvestor.email ?? member?.email ?? ''))
    setPhone(
      parseRawUsPhoneDigits(String(selectedInvestor.phone ?? member?.phone ?? '')),
    )
    setNoteExpirationDate(String(selectedInvestor.noteExpirationDate ?? '').slice(0, 10))
    setEntityName(selectedInvestor.entityName ?? '')
  }, [selectedInvestor?.id, selectedOrg?.id])

  useEffect(() => {
    if (!selectedOrg?.id) return
    let cancelled = false
    setInvestmentDate(null)
    fetch(`/api/orgs/${selectedOrg.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((org) => {
        // Keep a date typed while this was loading.
        if (!cancelled && org) setInvestmentDate((prev) => prev ?? String(org.investment_date ?? '').slice(0, 10))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [selectedOrg?.id])

  useEffect(() => {
    const orgId = selectedOrg?.id ?? null
    const len = initialAllocations?.length ?? 0
    const orgChanged = prevOrgIdRef.current !== orgId
    const allocationsJustLoaded = len > 0 && prevAllocationsLengthRef.current === 0
    prevOrgIdRef.current = orgId
    prevAllocationsLengthRef.current = len
    if (orgId && (orgChanged || allocationsJustLoaded)) {
      setAllocationDrafts((initialAllocations ?? []).map(allocationToDraft))
    }
  }, [selectedOrg?.id, initialAllocations])

  if (!selectedInvestor) return null

  const handleApply = async () => {
    if (!selectedOrg?.id) return

    const nameTrimmed = name.trim()
    const emailTrimmed = email.trim()
    if (!entityName.trim()) {
      setError('Entity name is required.')
      return
    }
    if (!emailTrimmed) {
      setError('Email is required.')
      return
    }

    for (let i = 0; i < allocationDrafts.length; i++) {
      const a = allocationDrafts[i]
      if (!a.company_id) { setError(`Allocation ${i + 1}: Company is required.`); return }
      if (!a.project_id) { setError(`Allocation ${i + 1}: Project is required.`); return }
      if (!a.allocation_amount) { setError(`Allocation ${i + 1}: Amount is required.`); return }
      if (!a.interest_rate_percentage) { setError(`Allocation ${i + 1}: Interest rate is required.`); return }
    }

    setError(null)
    setSubmitting(true)
    try {
      const orgUpdate = await orgsHook.update(selectedOrg.id, {
        name: entityName.trim(),
        note_expiration_date: noteExpirationDate || null,
        // Not loaded means unknown: leave the saved date alone.
        ...(investmentDate === null ? {} : { investment_date: investmentDate || null }),
      })
      if (orgUpdate === null) {
        setError(orgsHook.error ?? 'Failed to update organization.')
        return
      }

      const adminUserId = selectedOrg.members?.[0]?.user?.id
      if (adminUserId) {
        const userUpdate = await usersHook.update(adminUserId, {
          name: nameTrimmed,
          email: emailTrimmed,
          phone: phone || undefined,
        })
        if (userUpdate === null) {
          setError(usersHook.error ?? 'Failed to update investor contact.')
          return
        }
      }

      const existingDrafts = allocationDrafts.filter((d) => d.id)
      const newDrafts = allocationDrafts.filter((d) => !d.id)

      const buildUpdatePayload = (draft: AllocationDraft) => ({
        id: draft.id!,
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
      })

      const buildCreatePayload = (draft: AllocationDraft) => ({
        investor_org_id: selectedOrg.id,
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
      })

      if (existingDrafts.length > 0) {
        const updateResult = await allocationsHook.updateBulk(existingDrafts.map(buildUpdatePayload))
        if (updateResult === null) {
          setError(allocationsHook.error ?? 'Failed to update allocations.')
          return
        }
      }

      if (newDrafts.length > 0) {
        const createResult = await allocationsHook.createBulk(newDrafts.map(buildCreatePayload))
        if (createResult === null) {
          setError(allocationsHook.error ?? 'Failed to create allocations.')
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
    <div className="relative space-y-4">
      {/* Error Message - Absolute positioned at top */}
      {error && (
        <div className="sticky top-0 left-0 right-0 z-50 bg-red-100 text-destructive dark:text-red-500 text-sm p-2 flex items-center justify-between gap-2 border border-destructive/20">
          <span className="flex-1">{error}</span>
          <button
            onClick={() => setError(null)}
            className="flex-shrink-0 p-1 hover:bg-destructive/20 rounded transition-colors"
            aria-label="Dismiss error"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="flex gap-2 justify-end sticky top-1 bg-background/70 backdrop-blur-lg z-10 p-2">
        <PrimaryButton
          onClick={onCancel}
          variant="secondary"
          size="sm"
        >
          Cancel
        </PrimaryButton>
        <PrimaryButton
          onClick={handleApply}
          disabled={submitting}
          variant="primary"
          size="sm"
          icon={Check}
          iconPosition="left"
        >
          {submitting ? 'Saving…' : 'Save'}
        </PrimaryButton>
      </div>

      <div className="space-y-4 p-4">
          <GlassInput
          value={entityName}
          onChange={(e) => setEntityName(e.target.value)}
          placeholder="Enter entity name"
          label="Entity"
          type="text"
          theme="dark"
          size="sm"
          labelPosition="top"
          required={false}
        />
        <GlassInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter contact name"
          label="Contact name"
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
        {/*
          The investor's term lives here, not on each allocation: investors commit for a
          period and their capital moves between projects inside it, so a reallocation must
          not restart or drop the maturity. The accrual cutoff reads this whenever an
          allocation has no override of its own.
        */}
        <GlassInput
          value={investmentDate ?? ''}
          onChange={(e) => setInvestmentDate(e.target.value)}
          placeholder="YYYY-MM-DD"
          label="Investment Date"
          type="date"
          theme="dark"
          size="sm"
          labelPosition="top"
          required={false}
        />
        <MaturityTermPicker
          value={noteExpirationDate}
          onChange={setNoteExpirationDate}
          investmentDate={investmentDate ?? ''}
          label="Maturity Date"
          hint="Applies to every allocation for this investor. A 2-year note dated 12 Sep 2025 matures 11 Sep 2027."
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

export default InvestorSliderEditContainer
