'use client'

import React, { useEffect, useState } from 'react'
import { ProjectBoardTableItem } from '../config/table-config'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import DropdownSelect from '@/components/design/multi-select-2/dropdown-select'
import { Check, Building2, DollarSign, Handshake, Home, HardHat, FileCheck, FolderSymlink, Tag } from 'lucide-react'
import { useProjects, useEntityPickers } from '@/hooks'
import { leadingIsoDateFromApi } from '@/lib/utils'
import type { DropdownItem } from '@/components/design/multi-select-2/utils/types'
import GlassColorInput from '@/components/design/color/glass-color-input'
import { ConfigurationCreateInstructionsModal } from '@/features/admin-configuration/components/configuration-create-modal'

/**
 * Project Slider Edit Container
 *
 * Purpose: Edit the details of a selected project from the project board.
 * Used in: Portfolio Management → Project Board (Edit Drawer/Slider)
 * Why: Provides a focused form for updating project attributes and related orgs
 *
 * Function Index:
 * - leadingIsoDateFromApi: Calendar YYYY-MM-DD for date inputs (no UTC shift)
 * - formatNum: Convert numeric values to string for controlled inputs
 * - useEntityPickers: entity dropdown items + create-modal wiring, “New” badge
 *
 * Steps:
 * 1. Load reference data (companies, orgs); title companies via useEntityPickers
 * 2. Initialize form state from selectedProject
 * 3. Provide dropdowns with singleChoice selection
 * 4. Empty-search add opens ConfigurationCreateInstructionsModal (see create-flow hook)
 */

interface ProjectSliderEditContainerProps {
  selectedProject: ProjectBoardTableItem | null
  onDistributionViewOpen?: () => void
  onSuccess?: () => void
  /** Leaves edit mode without saving. Replaces the old header back-arrow. */
  onCancel?: () => void
}

function formatNum(value: number | null | undefined): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

const CLEAR_OPTION: DropdownItem = { id: '', label: 'None', value: '' }

/** Matches `project-details` section headings (no CollapsibleCard in edit). */
const EDIT_SECTION_HEADING =
  'text-xs font-semibold text-tertiary uppercase tracking-wider px-3 py-2 border-b border-foreground/10'

const ProjectSliderEditContainer = ({ selectedProject, onDistributionViewOpen, onSuccess, onCancel }: ProjectSliderEditContainerProps) => {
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

  // Form state — initialised from selectedProject
  const [companyId, setCompanyId] = useState<string | null>(selectedProject?.company_id ?? null)
  const [address, setAddress] = useState(typeof selectedProject?.address === 'object' ? selectedProject.address.label : (selectedProject?.address ?? ''))
  const [project_status_id, setProjectStatusId] = useState<string | null>(selectedProject?.project_status_id ?? null)
  const [purchase_price, setPurchasePrice] = useState(formatNum(selectedProject?.purchase_price))
  const [rehab_budget, setRehabBudget] = useState(formatNum(selectedProject?.rehab_budget))
  const [after_repair_value, setAfterRepairValue] = useState(formatNum(selectedProject?.after_repair_value))
  const [mortgage_amount, setMortgageAmount] = useState(formatNum(selectedProject?.mortgage_amount))
  const [monthly_mortgage_payment, setMonthlyMortgagePayment] = useState(formatNum(selectedProject?.monthly_mortgage_payment))
  const [lender_org_id, setLenderOrgId] = useState<string | null>(selectedProject?.lender_org_id ?? null)
  const [realtor_org_id, setRealtorOrgId] = useState<string | null>(selectedProject?.realtor_org_id ?? null)
  const [contractor_org_id, setContractorOrgId] = useState<string | null>(selectedProject?.contractor_org_id ?? null)
  const [title_company_id, setTitleCompanyId] = useState<string | null>(selectedProject?.title_company_id ?? null)
  const [purchase_closing_date, setPurchaseClosingDate] = useState(
    leadingIsoDateFromApi(selectedProject?.purchase_closing_date)
  )
  const [sale_date, setSaleDate] = useState(leadingIsoDateFromApi(selectedProject?.sale_date))
  const [color_bg, setColorBg] = useState<string | undefined>(selectedProject?.color_bg ?? undefined)
  const [color_text, setColorText] = useState<string | undefined>(selectedProject?.color_text ?? undefined)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedProject) return
    setCompanyId(selectedProject.company_id ?? null)
    setAddress(
      typeof selectedProject.address === 'object'
        ? selectedProject.address.label
        : (selectedProject.address ?? '')
    )
    setProjectStatusId(selectedProject.project_status_id ?? null)
    setPurchasePrice(formatNum(selectedProject.purchase_price))
    setRehabBudget(formatNum(selectedProject.rehab_budget))
    setAfterRepairValue(formatNum(selectedProject.after_repair_value))
    setMortgageAmount(formatNum(selectedProject.mortgage_amount))
    setMonthlyMortgagePayment(formatNum(selectedProject.monthly_mortgage_payment))
    setLenderOrgId(selectedProject.lender_org_id ?? null)
    setRealtorOrgId(selectedProject.realtor_org_id ?? null)
    setContractorOrgId(selectedProject.contractor_org_id ?? null)
    setTitleCompanyId(selectedProject.title_company_id ?? null)
    setPurchaseClosingDate(leadingIsoDateFromApi(selectedProject.purchase_closing_date))
    setSaleDate(leadingIsoDateFromApi(selectedProject.sale_date))
    setColorBg(selectedProject.color_bg ?? undefined)
    setColorText(selectedProject.color_text ?? undefined)
  }, [selectedProject?.id])

  if (!selectedProject) return null

  // Selected items for dropdowns (optional fields get CLEAR_OPTION when null)
  const selectedCompany = companyId ? companyPicker.items.find((i) => i.id === companyId) ?? null : null
  const selectedLender = lender_org_id ? lenderPicker.items.find((i) => i.id === lender_org_id) ?? null : null
  const selectedRealtor = realtor_org_id ? realtorPicker.items.find((i) => i.id === realtor_org_id) ?? null : null
  const selectedContractor = contractor_org_id ? contractorPicker.items.find((i) => i.id === contractor_org_id) ?? null : null
  const selectedTitleCompany = title_company_id ? titleCompanyPicker.items.find((i) => i.id === title_company_id) ?? null : null
  const selectedStatus = project_status_id
    ? statusPicker.items.find((i) => i.value === project_status_id) ?? null
    : null

  const toSingle = (item: DropdownItem | null) => (item ? [item] : [])
  const toSingleOrClear = (item: DropdownItem | null, cleared: boolean) =>
    cleared ? [CLEAR_OPTION] : toSingle(item)

  const handleSubmit = async () => {
    setError(null)
    if (!address.trim()) { setError('Address is required.'); return }
    if (!companyId) { setError('Company is required.'); return }

    setSubmitting(true)
    try {
      const isTemp = String(selectedProject?.id ?? '').startsWith('new-')

      if (isTemp) {
        // Create a new project (DO NOT send id; DB generates UUID)
        const createPayload = {
          company_id: companyId,
          address: address.trim(),
          project_status_id: project_status_id ?? undefined,
          purchase_price: purchase_price === '' ? undefined : Number(purchase_price),
          rehab_budget: rehab_budget === '' ? undefined : Number(rehab_budget),
          after_repair_value: after_repair_value === '' ? undefined : Number(after_repair_value),
          mortgage_amount: mortgage_amount === '' ? undefined : Number(mortgage_amount),
          monthly_mortgage_payment: monthly_mortgage_payment === '' ? undefined : Number(monthly_mortgage_payment),
          lender_org_id: lender_org_id || null,
          realtor_org_id: realtor_org_id || null,
          contractor_org_id: contractor_org_id || null,
          title_company_id: title_company_id || null,
          purchase_closing_date: purchase_closing_date.trim() || null,
          sale_date: sale_date.trim() || null,
          color_bg: color_bg ?? null,
          color_text: color_text ?? null,
        }
        const created = await projectsHook.create(createPayload as any)
        if (!created) {
          setError(projectsHook.error ?? 'Failed to create project.')
          return
        }
        onSuccess?.()
      } else {
        // Update existing project
        const payload = {
          company_id: companyId,
          address: address.trim(),
          project_status_id: project_status_id ?? undefined,
          purchase_price: purchase_price === '' ? undefined : Number(purchase_price),
          rehab_budget: rehab_budget === '' ? undefined : Number(rehab_budget),
          after_repair_value: after_repair_value === '' ? undefined : Number(after_repair_value),
          mortgage_amount: mortgage_amount === '' ? undefined : Number(mortgage_amount),
          monthly_mortgage_payment: monthly_mortgage_payment === '' ? undefined : Number(monthly_mortgage_payment),
          lender_org_id: lender_org_id || null,
          realtor_org_id: realtor_org_id || null,
          contractor_org_id: contractor_org_id || null,
          title_company_id: title_company_id || null,
          purchase_closing_date: purchase_closing_date.trim() || null,
          sale_date: sale_date.trim() || null,
          color_bg: color_bg ?? null,
          color_text: color_text ?? null,
        }
        const project = await projectsHook.update(selectedProject.id, payload as any)
        if (project) {
          onSuccess?.()
        } else {
          setError(projectsHook.error ?? 'Failed to update project.')
        }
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

  return (
    <>
    <div className="space-y-4">
      {/* Action Buttons */}
      <div className="flex gap-2 justify-end sticky top-1 bg-background/70 backdrop-blur-lg z-10 p-2">
        {onDistributionViewOpen && (
          <PrimaryButton
            onClick={onDistributionViewOpen}
            variant="secondary"
            size="sm"
            icon={FolderSymlink}
            iconPosition="right"
          >
            Close project
          </PrimaryButton>
        )}
        <PrimaryButton
          onClick={onCancel}
          variant="secondary"
          size="sm"
        >
          Cancel
        </PrimaryButton>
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

      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2">{error}</div>
      )}

      <div className="space-y-4 p-4">
        {/* Project Information — same order as project-details */}
        <div>
          <h3 className={EDIT_SECTION_HEADING}>Project Information</h3>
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
                selectedItems={toSingle(selectedCompany)}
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
                selectedItems={toSingleOrClear(selectedTitleCompany, !title_company_id)}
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
                selectedItems={toSingleOrClear(selectedLender, !lender_org_id)}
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
                selectedItems={toSingleOrClear(selectedRealtor, !realtor_org_id)}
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
                selectedItems={toSingleOrClear(selectedContractor, !contractor_org_id)}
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
          <h3 className={EDIT_SECTION_HEADING}>Purchase & sale</h3>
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
          <h3 className={EDIT_SECTION_HEADING}>Financials</h3>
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
          <h3 className={EDIT_SECTION_HEADING}>Metadata</h3>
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

export default ProjectSliderEditContainer
