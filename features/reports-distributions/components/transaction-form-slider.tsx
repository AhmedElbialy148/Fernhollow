'use client'

import React, { useCallback, useEffect, useState } from 'react'
import GlassInput from '@/components/design/glass-input'
import DropdownSelect from '@/components/design/multi-select-2/dropdown-select'
import PrimaryButton from '@/components/design/primary-button'
import { User, FolderOpen, DollarSign, Calendar, Check } from 'lucide-react'
import { useOrgs, useAllocations } from '@/hooks'
import type { DropdownItem } from '@/components/design/multi-select-2/utils/types'
import type { Allocation } from '@/lib/types'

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

/** Unique project from allocations (id + address for display) */
interface ProjectOption {
  id: string
  address: string
}

interface TransactionFormSliderProps {
  onSuccess?: () => void
  onCancel?: () => void
}

export default function TransactionFormSlider({ onSuccess, onCancel }: TransactionFormSliderProps) {
  const orgsHook = useOrgs()
  const allocationsHook = useAllocations()

  const [investors, setInvestors] = useState<DropdownItem[]>([])
  const [allocationsByInvestor, setAllocationsByInvestor] = useState<Record<string, Allocation[]>>({})
  const [loadingAllocationsForInvestor, setLoadingAllocationsForInvestor] = useState<Set<string>>(new Set())

  const [selectedInvestorId, setSelectedInvestorId] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [amount, setAmount] = useState('')
  const [transferDate, setTransferDate] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Load investor orgs for the investor dropdown
  useEffect(() => {
    orgsHook.getAll({ org_type: 'investor', limit: 500 }).then((res) => {
      if (res?.data) {
        setInvestors(
          res.data.map((o) => ({ id: o.id, label: o.name, value: o.id }))
        )
      }
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // When investor changes, fetch allocations and derive unique projects (with active allocations)
  useEffect(() => {
    if (!selectedInvestorId) {
      setAllocationsByInvestor({})
      setSelectedProjectId('')
      return
    }
    if (allocationsByInvestor[selectedInvestorId] !== undefined) {
      setSelectedProjectId('')
      return
    }
    const load = async () => {
      setLoadingAllocationsForInvestor((prev) => new Set(prev).add(selectedInvestorId))
      const res = await allocationsHook.getAll({
        investorOrgIds: [selectedInvestorId],
        limit: 500,
      })
      setLoadingAllocationsForInvestor((prev) => {
        const next = new Set(prev)
        next.delete(selectedInvestorId)
        return next
      })
      const list = res?.data ?? []
      const activeOnly = list.filter((a) => String(a.status).toLowerCase() === 'active')
      setAllocationsByInvestor((prev) => ({ ...prev, [selectedInvestorId]: activeOnly }))
      setSelectedProjectId('')
    }
    load()
  }, [selectedInvestorId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Unique projects that have at least one active allocation for the selected investor
  const projectOptions: ProjectOption[] = (() => {
    const allocs = selectedInvestorId ? allocationsByInvestor[selectedInvestorId] ?? [] : []
    const seen = new Set<string>()
    const out: ProjectOption[] = []
    for (const a of allocs) {
      const pid = a.project_id
      if (pid && !seen.has(pid)) {
        seen.add(pid)
        out.push({
          id: pid,
          address: (a.project as { address?: string })?.address ?? pid,
        })
      }
    }
    return out.sort((a, b) => a.address.localeCompare(b.address))
  })()

  const projectItems: DropdownItem[] = projectOptions.map((p) => ({
    id: p.id,
    label: p.address,
    value: p.id,
  }))

  const selectedInvestor = investors.find((o) => o.value === selectedInvestorId) ?? null
  const selectedProject = projectOptions.find((p) => p.id === selectedProjectId) ?? null
  const allocationsLoading = selectedInvestorId ? loadingAllocationsForInvestor.has(selectedInvestorId) : false

  const handleSubmit = useCallback(async () => {
    setError(null)
    if (!selectedInvestorId) {
      setError('Please select an investor.')
      return
    }
    if (!selectedProjectId) {
      setError('Please select a project.')
      return
    }
    const numAmount = Number(amount)
    if (!amount || isNaN(numAmount) || numAmount <= 0) {
      setError('Please enter a valid amount greater than 0.')
      return
    }

    setSubmitting(true)
    try {
      const body: Record<string, unknown> = {
        to_org_id: selectedInvestorId,
        project_id: selectedProjectId,
        amount: numAmount,
      }
      if (transferDate) {
        body.transfer_date = transferDate
      }
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data?.error ?? 'Failed to create transaction.')
        return
      }
      onSuccess?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create transaction.')
    } finally {
      setSubmitting(false)
    }
  }, [selectedInvestorId, selectedProjectId, amount, transferDate, onSuccess])

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2">
          {error}
        </div>
      )}

      {/* Investor */}
      <div className="flex flex-col gap-1">
        <label className="block text-xs text-foreground/60">Investor</label>
        <DropdownSelect
          icon={User}
          buttonText={selectedInvestor ? selectedInvestor.label : 'Select investor'}
          items={investors}
          selectedItems={selectedInvestor ? [selectedInvestor] : []}
          onSelectionChange={(sel: DropdownItem[]) => {
            if (sel.length > 0) setSelectedInvestorId(sel[0].value)
            else setSelectedInvestorId('')
          }}
          searchPlaceholder="Search investor..."
          searchable={investors.length > 5}
          selectedText="investor"
          {...dropdownProps}
        />
      </div>

      {/* Project (cascaded: projects with active allocations for this investor) */}
      <div className="flex flex-col gap-1">
        <label className="block text-xs text-foreground/60">Project</label>
        <DropdownSelect
          icon={FolderOpen}
          buttonText={
            !selectedInvestorId
              ? 'Select investor first'
              : allocationsLoading
                ? 'Loading…'
                : (() => {
                    const sel = projectItems.find((i) => i.value === selectedProjectId) ?? null
                    return sel ? sel.label : 'Select project'
                  })()
          }
          items={projectItems}
          selectedItems={
            !selectedInvestorId || allocationsLoading
              ? []
              : (() => {
                  const sel = projectItems.find((i) => i.value === selectedProjectId) ?? null
                  return sel ? [sel] : []
                })()
          }
          onSelectionChange={(sel: DropdownItem[]) => {
            if (sel.length > 0) setSelectedProjectId(sel[0].value)
          }}
          searchPlaceholder="Search project..."
          disabled={!selectedInvestorId || allocationsLoading}
          searchable={projectItems.length > 5}
          selectedText="project"
          {...dropdownProps}
        />
      </div>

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
        value={transferDate}
        onChange={(e) => setTransferDate(e.target.value)}
        placeholder="YYYY-MM-DD"
        label="Transfer date"
        type="date"
        theme="dark"
        size="sm"
        labelPosition="top"
        leftIcon={Calendar}
        required={false}
      />

      <div className="flex gap-2 justify-end pt-2">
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
          {submitting ? 'Creating…' : 'Create Transaction'}
        </PrimaryButton>
      </div>
    </div>
  )
}
