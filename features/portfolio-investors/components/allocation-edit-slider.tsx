'use client'

import React, { useState } from 'react'
import GlassInput from '@/components/design/glass-input'
import DropdownSelect from '@/components/design/multi-select-2/dropdown-select'
import PrimaryButton from '@/components/design/primary-button'
import { ArrowLeftRight, Check, DollarSign, Percent, Tag } from 'lucide-react'
import { useAllocations } from '@/hooks'
import {
  AllocationInvestmentMethodEnum,
  AllocationInvestmentTypeEnum,
  AllocationPaymentTermEnum,
  AllocationStatusEnum,
  INTEREST_TYPE_HINT,
  interestRatePeriodLabel,
} from '@/lib/constants'
import { formatDDMMYYYY, leadingIsoDateFromApi } from '@/lib/utils'
import { capitalizeAllFirstLetters } from '@/lib/utils'
import type { Allocation } from '@/lib/types'
import type { DropdownItem } from '@/components/design/multi-select-2/utils/types'
import ReadOnlyField from '@/components/design/read-only-field'

function enumToItems(obj: Record<string, string>): DropdownItem[] {
  return Object.values(obj).map((v) => ({ id: v, label: capitalizeAllFirstLetters(v), value: v }))
}

const methodItems = enumToItems(AllocationInvestmentMethodEnum)
const typeItems = enumToItems(AllocationInvestmentTypeEnum)
const termItems = enumToItems(AllocationPaymentTermEnum)
const statusItems = enumToItems(AllocationStatusEnum)

interface AllocationEditSliderProps {
  allocation: Allocation
  onSuccess?: () => void
  onCancel?: () => void
  /**
   * Opens the reallocation panel for this allocation. Omitted for viewers without edit
   * rights, and for a settled allocation, which has nothing left to move.
   */
  onReallocate?: () => void
}

/**
 * Value for an `<input type="date">`.
 *
 * Reads the leading `YYYY-MM-DD` rather than round-tripping through `Date`: a naive
 * timestamp like "2026-09-11T00:00:00" parses as *local* time, and `toISOString()` would
 * then shift it a day east of Greenwich.
 */
function toInputDate(dateStr: string | null | undefined): string {
  return leadingIsoDateFromApi(dateStr)
}

export default function AllocationEditSlider({ allocation, onSuccess, onCancel, onReallocate }: AllocationEditSliderProps) {
  const allocationsHook = useAllocations()

  const [amount, setAmount] = useState(String(allocation.allocation_amount ?? ''))
  const [interestRate, setInterestRate] = useState(String(allocation.interest_rate_percentage ?? ''))
  const [method, setMethod] = useState(allocation.investment_method ?? AllocationInvestmentMethodEnum.CASH)
  const [type, setType] = useState(allocation.investment_type ?? AllocationInvestmentTypeEnum.COMPOUNDED_INTEREST)
  const [profitSplit, setProfitSplit] = useState(allocation.profit_split_percentage != null ? String(allocation.profit_split_percentage) : '')
  const [paymentTerm, setPaymentTerm] = useState(allocation.payment_term ?? AllocationPaymentTermEnum.MONTHLY)
  const [status, setStatus] = useState(allocation.status ?? AllocationStatusEnum.ACTIVE)
  const [investmentDate, setInvestmentDate] = useState(toInputDate(allocation.investment_date))
  // Not shown anywhere in this slider any more — maturity belongs to the investor's term
  // (P1-2). Still read and resubmitted unchanged so an existing per-allocation override
  // survives an edit rather than being silently cleared; the accrual cutoff still prefers
  // it over the investor's date whenever one is set.
  const maturityDate = toInputDate(allocation.note_maturity_date)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)


  const dropdownProps = {
    searchable: true,
    width: '100%' as const,
    maxHeight: '300px',
    showSelectedItems: true,
    showItemCount: false,
    showCheckboxes: false,
    singleChoice: true,
    hideTopButtons: true,
    className: 'w-full',
  }

  const makeDropdown = (
    label: string,
    icon: typeof Tag,
    items: DropdownItem[],
    value: string,
    onChange: (v: string) => void,
    placeholder: string,
    /** Optional `title` tooltip on the label, for fields whose meaning is not obvious. */
    hint?: string,
  ) => {
    const selected = items.find((i) => i.value === value) ?? null
    return (
      <div className="flex flex-col gap-1">
        <label title={hint} className="block text-xs text-foreground/60">{label}</label>
        <DropdownSelect
          icon={icon}
          buttonText={selected ? selected.label : placeholder}
          items={items}
          selectedItems={selected ? [selected] : []}
          onSelectionChange={(sel: DropdownItem[]) => {
            if (sel.length > 0) onChange(sel[0].value)
          }}
          searchPlaceholder={`Search ${label.toLowerCase()}...`}
          {...dropdownProps}
          searchable={items.length > 5}
          selectedText={label.toLowerCase()}
        />
      </div>
    )
  }

  const handleSubmit = async () => {
    if (!amount) { setError('Amount is required.'); return }
    if (!interestRate) { setError('Interest rate is required.'); return }

    setError(null)
    setSubmitting(true)
    try {
      // company_id / project_id are intentionally not sent: the server allowlist rejects
      // them, and moving a position between projects belongs to Reallocate.
      const result = await allocationsHook.update(allocation.id, {
        allocation_amount: Number(amount),
        interest_rate_percentage: Number(interestRate),
        investment_method: method,
        investment_type: type,
        profit_split_percentage: profitSplit ? Number(profitSplit) : undefined,
        payment_term: paymentTerm,
        status,
        note_maturity_date: maturityDate
          ? formatDDMMYYYY(maturityDate)
          : undefined,
        investment_date: investmentDate
          ? formatDDMMYYYY(investmentDate)
          : undefined,
      })
      if (result) {
        onSuccess?.()
      } else {
        setError(allocationsHook.error ?? 'Failed to update allocation.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4 p-4">
      {/* No heading here: the drawer header already reads "Edit Allocation", and repeating
          it directly beneath was the same words twice in 40px. Actions right-align instead. */}
      <div className="flex items-center justify-end">
        <div className="flex gap-2">
          {/* Reallocation is a different operation from editing — it moves money and writes
              an audit entry — so it hands off to its own panel rather than living in this
              form. Hidden once the allocation is settled: nothing remains to move. */}
          {onReallocate && String(allocation.status ?? '').toLowerCase() !== AllocationStatusEnum.INACTIVE && (
            <PrimaryButton
              onClick={onReallocate}
              variant="secondary"
              size="sm"
              icon={ArrowLeftRight}
              iconPosition="left"
              title="Move this position to another project without closing this one"
            >
              Reallocate
            </PrimaryButton>
          )}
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
            {submitting ? 'Saving…' : 'Save'}
          </PrimaryButton>
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2">{error}</div>
      )}

      {/*
        Project and company are shown read-only.

        They were editable controls that did nothing: `AllocationEditSlider` sent
        `project_id` and `company_id`, but neither is in ALLOWED_ALLOCATION_UPDATE_FIELDS
        (deliberate hardening), so the PUT silently discarded them and the allocation
        stayed where it was.

        Rather than open the allowlist, moving a position between projects now belongs to
        Reallocate, which splits principal from interest, sets the accrual basis so
        transferred interest does not compound, and writes an audit row. A silent
        project swap here would bypass all three.
      */}
      <div className="grid grid-cols-2 gap-3">
        <ReadOnlyField
          label="Company"
          value={allocation.project?.company?.name ?? allocation.company?.name}
          placeholder="Unknown company"
        />
        <ReadOnlyField
          label="Project"
          value={allocation.project?.address}
          placeholder="Unknown project"
        />
      </div>
      <p className="-mt-2 text-[11px] text-foreground/50">
        To move this position to another project, use <strong>Reallocate</strong> above.
      </p>

      {makeDropdown('Status', Tag, statusItems, status, setStatus, 'Select Status')}

      <div className="grid grid-cols-2 gap-3">
        <GlassInput
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          label="Amount"
          type="number"
          theme="dark"
          size="sm"
          labelPosition="top"
          leftIcon={DollarSign}
          required={false}
        />
        <GlassInput
          value={interestRate}
          onChange={(e) => setInterestRate(e.target.value)}
          placeholder="0.00"
          // Period named in the label: Interest Type decides how this number is read.
          label={`Interest Rate (${interestRatePeriodLabel(type)})`}
          type="number"
          theme="dark"
          size="sm"
          labelPosition="top"
          rightIcon={Percent}
          required={false}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        {makeDropdown('Method', Tag, methodItems, method, setMethod, 'Select')}
        {makeDropdown('Interest Type', Tag, typeItems, type, setType, 'Select', INTEREST_TYPE_HINT)}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {makeDropdown('Payment Term', Tag, termItems, paymentTerm, setPaymentTerm, 'Select')}
        <GlassInput
          value={profitSplit}
          onChange={(e) => setProfitSplit(e.target.value)}
          placeholder="Optional"
          label="Profit Split %"
          type="number"
          theme="dark"
          size="sm"
          labelPosition="top"
          rightIcon={Percent}
          required={false}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <GlassInput
          value={investmentDate}
          onChange={(e) => setInvestmentDate(e.target.value)}
          placeholder="YYYY-MM-DD"
          label="Investment Date"
          type="date"
          theme="dark"
          size="sm"
          labelPosition="top"
          required={false}
        />
      </div>
    </div>
  )
}
