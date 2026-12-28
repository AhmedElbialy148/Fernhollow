'use client'

import React, { useEffect, useState } from 'react'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import DropdownSelect from '@/components/design/multi-select-2/dropdown-select'
import { Check, Building2, DollarSign, Handshake, Home, HardHat, FileCheck, Tag } from 'lucide-react'
import { useProjects, useEntityPickers } from '@/hooks'
import type { Project } from '@/lib/types'
import type { DropdownItem } from '@/components/design/multi-select-2/utils/types'
import GlassColorInput from '@/components/design/color/glass-color-input'
import { ConfigurationCreateInstructionsModal } from '@/features/admin-configuration/components/configuration-create-modal'

/** Matches `project-details` / edit slider section headings. */
const ADD_SECTION_HEADING =
  'text-xs font-semibold text-tertiary uppercase tracking-wider px-3 py-2 border-b border-foreground/10'

const CLEAR_OPTION: DropdownItem = { id: '', label: 'None', value: '' }

interface ProjectSliderAddContainerProps {
  onSuccess?: (project: Project) => void
  onCancel?: () => void
}

export default function ProjectSliderAddContainer({ onSuccess, onCancel }: ProjectSliderAddContainerProps) {
  const projectsHook = useProjects()

  const {
    titleCompanies: titleCompanyPicker,
    contractors: contractorPicker,
    realtors: realtorPicker,
    lenders: lenderPicker,
    companies: companyPicker,
    projectStatuses: statusPicker,
    openCreateModal,
    createModal,
  } = useEntityPickers()

  const [project_status_id, setProjectStatusId] = useState<string | null>(null)

  const [companyId, setCompanyId] = useState<string | null>(null)
  const [address, setAddress] = useState('')
  const [purchase_price, setPurchasePrice] = useState<string>('')
  const [rehab_budget, setRehabBudget] = useState<string>('')
  const [after_repair_value, setAfterRepairValue] = useState<string>('')
  const [mortgage_amount, setMortgageAmount] = useState<string>('')
  const [monthly_mortgage_payment, setMonthlyMortgagePayment] = useState<string>('')
  const [lender_org_id, setLenderOrgId] = useState<string | null>(null)
  const [realtor_org_id, setRealtorOrgId] = useState<string | null>(null)
  const [contractor_org_id, setContractorOrgId] = useState<string | null>(null)
  const [title_company_id, setTitleCompanyId] = useState<string | null>(null)
  const [purchase_closing_date, setPurchaseClosingDate] = useState<string>('')
  const [sale_date, setSaleDate] = useState<string>('')
  const [color_bg, setColorBg] = useState<string | undefined>('transparent')
  const [color_text, setColorText] = useState<string | undefined>(undefined)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!statusPicker.items.length) return
    setProjectStatusId((prev) => {
      if (prev) return prev
      return statusPicker.defaultId
    })
  }, [statusPicker.items, statusPicker.defaultId])

  const selectedCompany = companyId ? companyPicker.items.find((item) => item.id === companyId) ?? null : null
  const selectedLender = lender_org_id ? lenderPicker.items.find((item) => item.id === lender_org_id) ?? null : null
  const selectedRealtor = realtor_org_id ? realtorPicker.items.find((item) => item.id === realtor_org_id) ?? null : null
  const selectedContractor = contractor_org_id ? contractorPicker.items.find((item) => item.id === contractor_org_id) ?? null : null
  const selectedTitleCompany = title_company_id ? titleCompanyPicker.items.find((item) => item.id === title_company_id) ?? null : null
  const selectedStatus = project_status_id
    ? statusPicker.items.find((i) => i.value === project_status_id) ?? null
    : null

  const toSingle = (item: DropdownItem | null) => (item ? [item] : [])
  const toSingleOrClear = (item: DropdownItem | null, cleared: boolean) =>
    cleared ? [CLEAR_OPTION] : toSingle(item)

  const selectedCompanyItems = toSingle(selectedCompany)
  const selectedLenderItems = toSingleOrClear(selectedLender, !lender_org_id)
  const selectedRealtorItems = toSingleOrClear(selectedRealtor, !realtor_org_id)
  const selectedContractorItems = toSingleOrClear(selectedContractor, !contractor_org_id)
  const selectedTitleCompanyItems = toSingleOrClear(selectedTitleCompany, !title_company_id)

  const handleSubmit = async () => {
    setError(null)
    if (!address.trim()) {
      setError('Address is required.')
      return
    }
    if (!companyId) {
      setError('Company is required.')
      return
    }
    if (!project_status_id) {
      setError('Status is required.')
      return
    }
    setSubmitting(true)
    try {
      const payload = {
        company_id: companyId,
        address: address.trim(),
        project_status_id,
        purchase_price: purchase_price === '' ? undefined : Number(purchase_price),
        rehab_budget: rehab_budget === '' ? undefined : Number(rehab_budget),
        after_repair_value: after_repair_value === '' ? undefined : Number(after_repair_value),
        mortgage_amount: mortgage_amount === '' ? undefined : Number(mortgage_amount),
        monthly_mortgage_payment:
          monthly_mortgage_payment === '' ? undefined : Number(monthly_mortgage_payment),
        lender_org_id: lender_org_id || null,
        realtor_org_id: realtor_org_id || null,
        contractor_org_id: contractor_org_id || null,
        title_company_id: title_company_id || null,
        purchase_closing_date: purchase_closing_date.trim() || undefined,
        sale_date: sale_date.trim() || undefined,
        color_bg: color_bg ?? null,
        color_text: color_text ?? null,
      }
      const project = await projectsHook.create(payload)
      if (project) {
        onSuccess?.(project)
      } else {
        setError(projectsHook.error ?? 'Failed to create project.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const dropdownProps = {
    searchable: true,
    width: '100%' as const,
    maxHeight: '400px',
    showSelectedItems: true,
    showItemCount: false,
    showCheckboxes: false,
    singleChoice: true,
    hideTopButtons: true,
    className: 'w-full',
  }

  const stickyActionsClass =
    'flex gap-2 justify-end sticky top-1 bg-background/70 backdrop-blur-lg z-10 p-2'

  return (
    <>
    <div className="space-y-4">
      <div className={stickyActionsClass}>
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
          {submitting ? 'Creating…' : 'Create Project'}
        </PrimaryButton>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2 px-4">
          {error}
        </div>
      )}

      <div className="space-y-4 p-4 pt-0">
        <div>
          <h3 className={ADD_SECTION_HEADING}>Project Information</h3>
          <div className="mt-4 space-y-4 pl-2">
            <GlassInput
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Enter address"
              label="Address"
              type="text"
              theme="dark"
              size="sm"
              labelPosition="top"
              required={false}
            />
            <div className="flex flex-col gap-1">
              <label className="block text-sm font-medium">Company</label>
              <DropdownSelect
                icon={Building2}
                buttonText={selectedCompany ? selectedCompany.label : 'Select Company'}
                items={companyPicker.items}
                selectedItems={selectedCompanyItems}
                onSelectionChange={(items: DropdownItem[]) => {
                  if (items.length > 0) setCompanyId(String(items[0].id))
                }}
                searchPlaceholder="Search company..."
                {...dropdownProps}
                selectedText="company"
                onRequestCreateForm={(q) => openCreateModal('companies', q)}
                closeOnClickOutside={false}
                isItemNew={companyPicker.isItemNew}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="block text-sm font-medium">Title Company</label>
              <DropdownSelect
                icon={FileCheck}
                buttonText={selectedTitleCompany ? selectedTitleCompany.label : 'None'}
                items={[CLEAR_OPTION, ...titleCompanyPicker.items]}
                selectedItems={selectedTitleCompanyItems}
                onSelectionChange={(items: DropdownItem[]) => {
                  if (items.length > 0) setTitleCompanyId(items[0].id === '' ? null : String(items[0].id))
                }}
                searchPlaceholder="Search title company..."
                {...dropdownProps}
                selectedText="title company"
                onRequestCreateForm={(q) => openCreateModal('titleCompanies', q)}
                closeOnClickOutside={false}
                isItemNew={titleCompanyPicker.isItemNew}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="block text-sm font-medium">Lender</label>
              <DropdownSelect
                icon={Handshake}
                buttonText={selectedLender ? selectedLender.label : 'None'}
                items={[CLEAR_OPTION, ...lenderPicker.items]}
                selectedItems={selectedLenderItems}
                onSelectionChange={(items: DropdownItem[]) => {
                  if (items.length > 0) setLenderOrgId(items[0].id === '' ? null : String(items[0].id))
                }}
                searchPlaceholder="Search lender..."
                {...dropdownProps}
                selectedText="lender"
                onRequestCreateForm={(q) => openCreateModal('lenders', q)}
                closeOnClickOutside={false}
                isItemNew={lenderPicker.isItemNew}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="block text-sm font-medium">Realtor</label>
              <DropdownSelect
                icon={Home}
                buttonText={selectedRealtor ? selectedRealtor.label : 'None'}
                items={[CLEAR_OPTION, ...realtorPicker.items]}
                selectedItems={selectedRealtorItems}
                onSelectionChange={(items: DropdownItem[]) => {
                  if (items.length > 0) setRealtorOrgId(items[0].id === '' ? null : String(items[0].id))
                }}
                searchPlaceholder="Search realtor..."
                {...dropdownProps}
                selectedText="realtor"
                onRequestCreateForm={(q) => openCreateModal('realtors', q)}
                closeOnClickOutside={false}
                isItemNew={realtorPicker.isItemNew}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="block text-sm font-medium">Contractor</label>
              <DropdownSelect
                icon={HardHat}
                buttonText={selectedContractor ? selectedContractor.label : 'None'}
                items={[CLEAR_OPTION, ...contractorPicker.items]}
                selectedItems={selectedContractorItems}
                onSelectionChange={(items: DropdownItem[]) => {
                  if (items.length > 0) setContractorOrgId(items[0].id === '' ? null : String(items[0].id))
                }}
                searchPlaceholder="Search contractor..."
                {...dropdownProps}
                selectedText="contractor"
                onRequestCreateForm={(q) => openCreateModal('contractors', q)}
                closeOnClickOutside={false}
                isItemNew={contractorPicker.isItemNew}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="block text-sm font-medium">Status</label>
              <DropdownSelect
                icon={Tag}
                buttonText={selectedStatus ? selectedStatus.label : 'Select Status'}
                items={statusPicker.items}
                selectedItems={toSingle(selectedStatus)}
                onSelectionChange={(items: DropdownItem[]) => {
                  if (items.length > 0) setProjectStatusId(String(items[0].value))
                }}
                searchPlaceholder="Search status..."
                {...dropdownProps}
                selectedText="status"
                onRequestCreateForm={(q) => openCreateModal('projectStatuses', q)}
                closeOnClickOutside={false}
                isItemNew={statusPicker.isItemNew}
                sortFilteredByLabel={false}
              />
            </div>
          </div>
        </div>

        <div>
          <h3 className={ADD_SECTION_HEADING}>Purchase & sale</h3>
          <div className="mt-4 space-y-4 pl-2">
            <GlassInput
              value={purchase_price}
              onChange={(e) => setPurchasePrice(e.target.value)}
              placeholder="Enter purchase price"
              label="Purchase Price"
              type="number"
              theme="dark"
              size="sm"
              labelPosition="top"
              leftIcon={DollarSign}
              required={false}
            />
            <GlassInput
              value={purchase_closing_date}
              onChange={(e) => setPurchaseClosingDate(e.target.value)}
              placeholder="YYYY-MM-DD"
              label="Purchase Closing Date"
              type="date"
              theme="dark"
              size="sm"
              labelPosition="top"
              required={false}
            />
            <GlassInput
              value={sale_date}
              onChange={(e) => setSaleDate(e.target.value)}
              placeholder="YYYY-MM-DD"
              label="Sale Date"
              type="date"
              theme="dark"
              size="sm"
              labelPosition="top"
              required={false}
            />
          </div>
        </div>

        <div>
          <h3 className={ADD_SECTION_HEADING}>Financials</h3>
          <div className="mt-4 space-y-4 pl-2">
            <GlassInput
              value={rehab_budget}
              onChange={(e) => setRehabBudget(e.target.value)}
              placeholder="Enter rehab budget"
              label="Rehab Budget"
              type="number"
              theme="dark"
              size="sm"
              labelPosition="top"
              leftIcon={DollarSign}
              required={false}
            />
            <GlassInput
              value={after_repair_value}
              onChange={(e) => setAfterRepairValue(e.target.value)}
              placeholder="Enter after repair value"
              label="After Repair Value"
              type="number"
              theme="dark"
              size="sm"
              labelPosition="top"
              leftIcon={DollarSign}
              required={false}
            />
            <GlassInput
              value={mortgage_amount}
              onChange={(e) => setMortgageAmount(e.target.value)}
              placeholder="Enter mortgage amount"
              label="Loan Amount"
              type="number"
              theme="dark"
              size="sm"
              labelPosition="top"
              leftIcon={DollarSign}
              required={false}
            />
            <GlassInput
              value={monthly_mortgage_payment}
              onChange={(e) => setMonthlyMortgagePayment(e.target.value)}
              placeholder="Enter monthly mortgage payment"
              label="Monthly Mortgage Payment"
              type="number"
              theme="dark"
              size="sm"
              labelPosition="top"
              leftIcon={DollarSign}
              required={false}
            />
          </div>
        </div>

        <div>
          <h3 className={ADD_SECTION_HEADING}>Metadata</h3>
          <div className="mt-4 space-y-4 pl-2">
            <GlassColorInput label="Background Color" value={color_bg} onChange={setColorBg} />
            <GlassColorInput label="Text Color" value={color_text} onChange={setColorText} />
          </div>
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
