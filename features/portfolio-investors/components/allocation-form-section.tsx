'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import GlassInput from '@/components/design/glass-input'
import DropdownSelect from '@/components/design/multi-select-2/dropdown-select'
import PrimaryButton from '@/components/design/primary-button'
import { Plus, Trash2, DollarSign, Percent, FolderOpen, Tag, ChevronDownIcon, Building2 } from 'lucide-react'
import CollapsibleCard from '@/components/design/CollapsibleCard-sm'
import { useProjects } from '@/hooks'
import {
  AllocationInvestmentMethodEnum,
  AllocationInvestmentTypeEnum,
  AllocationPaymentTermEnum,
  INTEREST_TYPE_HINT,
  interestRatePeriodLabel,
} from '@/lib/constants'
import type { DropdownItem } from '@/components/design/multi-select-2/utils/types'
import { capitalizeAllFirstLetters } from '@/lib/utils'

export interface AllocationDraft {
  id?: string
  company_id: string
  project_id: string
  allocation_amount: string
  interest_rate_percentage: string
  investment_method: string
  investment_type: string
  profit_split_percentage: string
  payment_term: string
  note_maturity_date: string
  investment_date: string
}

export function emptyAllocationDraft(): AllocationDraft {
  return {
    company_id: '',
    project_id: '',
    allocation_amount: '',
    interest_rate_percentage: '',
    investment_method: AllocationInvestmentMethodEnum.CASH,
    investment_type: AllocationInvestmentTypeEnum.COMPOUNDED_INTEREST,
    profit_split_percentage: '',
    payment_term: AllocationPaymentTermEnum.MONTHLY,
    note_maturity_date: '',
    investment_date: '',
  }
}

function enumToItems(obj: Record<string, string>): DropdownItem[] {
  return Object.values(obj).map((v) => ({ id: v, label: capitalizeAllFirstLetters(v), value: v }))
}

const methodItems = enumToItems(AllocationInvestmentMethodEnum)
const typeItems = enumToItems(AllocationInvestmentTypeEnum)
const termItems = enumToItems(AllocationPaymentTermEnum)

interface AllocationFormSectionProps {
  allocations: AllocationDraft[]
  onChange: (allocations: AllocationDraft[]) => void
  /** Company dropdown options (e.g. from `useEntityPickers().companies.items`). */
  companyItems: DropdownItem[]
  /** Opens admin create-company modal with search query prefilled. */
  onRequestCreateCompany: (query: string) => void
  isCompanyNew: (item: DropdownItem) => boolean
}

export default function AllocationFormSection({
  allocations,
  onChange,
  companyItems,
  onRequestCreateCompany,
  isCompanyNew,
}: AllocationFormSectionProps) {
  const projectsHook = useProjects()
  const [projectsByCompany, setProjectsByCompany] = useState<Record<string, DropdownItem[]>>({})
  const [loadingCompanyIds, setLoadingCompanyIds] = useState<Set<string>>(new Set())
  const loadingRef = useRef<Set<string>>(new Set())

  const companyIdsToFetch = allocations
    .map((a) => a.company_id)
    .filter(Boolean) as string[]
  const uniqueCompanyIds = Array.from(new Set(companyIdsToFetch))

  useEffect(() => {
    uniqueCompanyIds.forEach((companyId) => {
      if (projectsByCompany[companyId] !== undefined || loadingRef.current.has(companyId)) return
      loadingRef.current.add(companyId)
      setLoadingCompanyIds((prev) => new Set(prev).add(companyId))
      projectsHook.getAll({ limit: 500, company_ids: [companyId] }).then((res) => {
        const items = res?.data ? res.data.map((p) => ({ id: p.id, label: p.address, value: p.id, color_bg: p.color_bg, color_text: p.color_text })) : []
        setProjectsByCompany((prev) => ({ ...prev, [companyId]: items }))
        loadingRef.current.delete(companyId)
        setLoadingCompanyIds((prev) => {
          const next = new Set(prev)
          next.delete(companyId)
          return next
        })
      })
    })
  }, [uniqueCompanyIds.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback(
    (index: number, field: keyof AllocationDraft, value: string) => {
      const next = [...allocations]
      next[index] = { ...next[index], [field]: value }
      if (field === 'company_id') {
        next[index].project_id = ''
      }
      onChange(next)
    },
    [allocations, onChange]
  )

  const add = () => onChange([...allocations, emptyAllocationDraft()])
  const remove = (index: number) => onChange(allocations.filter((_, i) => i !== index))

  const dropdownProps = {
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
    index: number,
    label: string,
    icon: typeof Tag,
    items: DropdownItem[],
    field: keyof AllocationDraft,
    placeholder: string,
    /** Optional `title` tooltip on the label, for fields whose meaning is not obvious. */
    hint?: string,
  ) => {
    const selected = items.find((i) => i.value === allocations[index][field]) ?? null
    return (
      <div className="flex gap-2 w-[150px] flex-col mb-2 items-start">
        <label
          title={hint}
          className="block
        text-sm
        false
        text-foreground font-medium">{label}</label>
        <DropdownSelect
          icon={icon}
          buttonText={selected ? selected.label : placeholder}
          items={items}
          selectedItems={selected ? [selected] : []}
          onSelectionChange={(sel: DropdownItem[]) => {
            if (sel.length > 0) update(index, field, sel[0].value)
          }}
          searchPlaceholder={`Search ${label.toLowerCase()}...`}
          {...dropdownProps}
          searchable={items.length > 5}
          selectedText={label.toLowerCase()}
        />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-foreground/80">Allocations</h3>
        <PrimaryButton
          onClick={add}
          variant="secondary"
          size="sm"
          icon={Plus}
          iconPosition="left"
        >
          Add
        </PrimaryButton>
      </div>

      {allocations.length === 0 && (
        <p className="text-xs text-foreground/40 italic">No allocations added yet.</p>
      )}

      {allocations.map((alloc, idx) => {
        const isExisting = !!alloc.id;
        const existingCount = allocations.slice(0, idx).filter((a) => a.id).length;
        const newCount = allocations.slice(0, idx).filter((a) => !a.id).length;
        const headerText = isExisting ? `Existing allocation ${existingCount + 1}` : `New allocation ${newCount + 1}`;
        const companyId = alloc.company_id || '';
        const projects = companyId ? projectsByCompany[companyId] ?? [] : [];
        const projectsLoading = companyId ? loadingCompanyIds.has(companyId) : false;
        const selectedCompany = companyId ? (companyItems.find((c) => c.value === companyId) ?? null) : null;
        const cardKey = alloc.id ?? 'new-' + String(idx);
        return (
          <CollapsibleCard
            key={cardKey}
            headerText={headerText}
            rightIcon={ChevronDownIcon}
            defaultOpen={isExisting ? false : true}
            variant="sm"
            hideScrollbar={false}
          >
          <div className="space-y-3 p-3">
            {!isExisting && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => remove(idx)}
                className="text-foreground/40 hover:text-destructive transition-colors flex items-center gap-1 text-xs"
              >
                <Trash2 size={14} />
                Remove
              </button>
            </div>
            )}

            {/* Company */}
            <div className="flex flex-col gap-1">
              <label className="block text-xs text-foreground/60">Company</label>
              <DropdownSelect
                icon={Building2}
                buttonText={selectedCompany ? selectedCompany.label : 'Select Company'}
                items={companyItems}
                selectedItems={selectedCompany ? [selectedCompany] : []}
                onSelectionChange={(sel: DropdownItem[]) => {
                  if (sel.length > 0) update(idx, 'company_id', sel[0].value)
                  else update(idx, 'company_id', '')
                }}
                searchPlaceholder="Search company..."
                searchable={true}
                selectedText="company"
                {...dropdownProps}
                onRequestCreateForm={onRequestCreateCompany}
                closeOnClickOutside={false}
                isItemNew={isCompanyNew}
              />
            </div>

            {/* Project (only after company is selected) */}
            <div className="flex flex-col gap-1">
              <label className="block text-xs text-foreground/60">Project</label>
              <DropdownSelect
                icon={FolderOpen}
                buttonText={
                  !companyId
                    ? 'Select Company first'
                    : projectsLoading
                      ? 'Loading…'
                      : (() => {
                          const selected = projects.find((i) => i.value === alloc.project_id) ?? null
                          return selected ? selected.label : 'Select Project'
                        })()
                }
                items={projects}
                selectedItems={
                  !companyId || projectsLoading
                    ? []
                    : (() => {
                        const selected = projects.find((i) => i.value === alloc.project_id) ?? null
                        return selected ? [selected] : []
                      })()
                }
                onSelectionChange={(sel: DropdownItem[]) => {
                  if (sel.length > 0) update(idx, 'project_id', sel[0].value)
                }}
                searchPlaceholder="Search project..."
                disabled={!companyId || projectsLoading}
                searchable={projects.length > 5}
                selectedText="project"
                {...dropdownProps}
              />
            </div>

          {/* Amount + Rate side by side + Method + Type */}
          <div className="flex flex-row flex-wrap gap-3">
            <GlassInput
              value={alloc.allocation_amount}
              onChange={(e) => update(idx, 'allocation_amount', e.target.value)}
              placeholder="0.00"
              label="Amount"
              type="number"
              theme="dark"
              size="sm"
              labelPosition="top"
              leftIcon={DollarSign}
              required={false}
              className="w-[150px]"
            />
            {/* The label names the rate's period, because Interest Type now decides how
                this number is read — 15% annual and 15% monthly are wildly different. */}
            <GlassInput
              value={alloc.interest_rate_percentage}
              onChange={(e) => update(idx, 'interest_rate_percentage', e.target.value)}
              placeholder="0.00"
              label={`Interest Rate (${interestRatePeriodLabel(alloc.investment_type)})`}
              type="number"
              theme="dark"
              size="sm"
              labelPosition="top"
              rightIcon={Percent}
              required={false}
              className="w-[150px]"
            />

            {makeDropdown(idx, 'Method', Tag, methodItems, 'investment_method', 'Select')}
            {makeDropdown(
              idx,
              'Interest Type',
              Tag,
              typeItems,
              'investment_type',
              'Select',
              INTEREST_TYPE_HINT,
            )}


          {/* Payment Term + Profit Split */}
            {makeDropdown(idx, 'Payment Term', Tag, termItems, 'payment_term', 'Select')}
            <GlassInput
              value={alloc.profit_split_percentage}
              onChange={(e) => update(idx, 'profit_split_percentage', e.target.value)}
              placeholder="Optional"
              label="Profit Split %"
              type="number"
              theme="dark"
              size="sm"
              labelPosition="top"
              rightIcon={Percent}
              required={false}
              className="w-[150px]"
            />

          {/* Investment Date */}
          <GlassInput
              value={alloc.investment_date}
              onChange={(e) => update(idx, 'investment_date', e.target.value)}
              placeholder="YYYY-MM-DD"
              label="Investment Date"
              type="date"
              theme="dark"
              size="sm"
              labelPosition="top"
              required={false}
              className="w-[150px]"
            />
            {/*
              No maturity input here: it is the investor's term, set once on the investor
              record (P1-2). The draft keeps `note_maturity_date` and the API still accepts
              it, so a per-allocation override can be reinstated without a data change —
              the accrual cutoff already prefers the allocation's own date when one is set.
            */}

          </div>


          </div>
        </CollapsibleCard>
        );
      })}
    </div>
  )
}
