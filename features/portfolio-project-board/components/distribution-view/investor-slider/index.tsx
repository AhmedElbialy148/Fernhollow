'use client'

import React, { useState, useEffect, useMemo, useRef } from 'react'
import { Allocation, Project } from '@/lib/types'
import { useProjects } from '@/hooks'
import { useAllocations } from '@/hooks'
import InvestorSummaryGrid from './investor-summary-grid'
import AllocationTypeSelector, { AllocationMode } from './allocation-type-selector'
import DistributionInputs from './distribution-inputs'
import ReallocationProjects from './reallocation-projects'
import DifferenceIndicators from './difference-indicators'
import DistributionPreview, { ReallocationProjectPreview } from './distribution-preview'
import PrimaryButton from '@/components/design/primary-button'

interface InvestorDetailSliderContentProps {
  selectedAllocation: Allocation | null
  currentProjectId?: string
  onSuccess?: () => void
}

/**
 * Investor Detail Slider Content Component
 * 
 * Main content component for the investor detail slider.
 * Holds multiple components in a flex-col layout.
 * 
 * ALLOCATION MODE SYSTEM:
 * ======================
 * This component manages three allocation modes that determine how funds are distributed:
 * 
 * 1. Full Distribution:
 *    - Distribution amount = Total Available Balance
 *    - Re-allocation amount = 0
 *    - Re-allocation input is DISABLED
 *    - Reallocation Projects component is HIDDEN
 *    - Use case: Investor receives full payout, no funds re-allocated to other projects
 * 
 * 2. Full Re-allocation:
 *    - Distribution amount = 0
 *    - Re-allocation amount = Total Available Balance
 *    - Distribution input is DISABLED
 *    - Reallocation Projects component is VISIBLE
 *    - Use case: All funds are re-allocated to another project, no payout to investor
 * 
 * 3. Split Distribution:
 *    - Distribution amount = Total Available Balance / 2
 *    - Re-allocation amount = Total Available Balance / 2
 *    - Both inputs are ENABLED (user can adjust)
 *    - Reallocation Projects component is VISIBLE
 *    - Use case: Funds are split between payout and re-allocation
 * 
 * When the allocation mode changes, the input values are automatically calculated and populated.
 * The disabled states prevent users from entering conflicting values based on the selected mode.
 * 
 * REALLOCATION PROJECTS SYSTEM:
 * =============================
 * When not in "Full Distribution" mode, users can allocate reallocation funds to multiple projects:
 * 
 * - Component displays a table with: Select Project, Allocation amount, Remove columns
 * - Users can add multiple reallocation project rows
 * - One row is added by default when component becomes visible
 * - Each row tracks: project_id and allocation_amount
 * - Sum of all reallocation project allocations is tracked and passed to Difference Indicators
 * 
 * DIFFERENCE INDICATORS SYSTEM:
 * =============================
 * Provides real-time validation feedback to users:
 * 
 * Row 1 - Distribution/Re-allocation Sum Validation:
 *    - Compares sum of Distribution + Re-allocation amounts vs Total Available Balance
 *    - Green text + checkmark: Sum equals total (valid)
 *    - Red text + X: Sum is higher or lower than total (invalid)
 *    - Shows exact difference amount when invalid
 * 
 * Row 2 - Remaining Re-allocation Balance:
 *    - Calculates: Re-allocation amount - Sum of all reallocation project allocations
 *    - Green text + checkmark: Remaining balance is 0 (all reallocation funds allocated)
 *    - Red text + X: Remaining balance is not 0 (unallocated funds remain)
 *    - Displays formatted currency value
 * 
 * Legend:
 *    - Green circle + "Valid" label: Indicates valid state
 *    - Red circle + "Invalid" label: Indicates invalid state
 * 
 * STATE MANAGEMENT:
 * ================
 * - selectedAllocationMode: Tracks which allocation mode is selected (null, 'full-distribution', 'full-reallocation', 'split-distribution')
 * - distributionAmount: String value of distribution input (controlled)
 * - reallocationAmount: String value of reallocation input (controlled)
 * - reallocationProjectsSum: Number sum of all reallocation project allocation amounts (updated via callback from ReallocationProjects)
 * 
 * The component uses useEffect to automatically populate input values when allocation mode changes.
 */
const InvestorDetailSliderContent: React.FC<InvestorDetailSliderContentProps> = ({
  selectedAllocation,
  currentProjectId,
  onSuccess
}) => {
  const { getAll: getProjects } = useProjects()
  // `create` is deliberately not pulled in any more: destination allocations are created
  // server-side by the reallocate route, so they are atomic with settling the source.
  const { update: updateAllocation } = useAllocations()
  const [selectedAllocationMode, setSelectedAllocationMode] = useState<AllocationMode | null>('full-distribution')
  const [distributionAmount, setDistributionAmount] = useState<string>('')
  const [reallocationAmount, setReallocationAmount] = useState<string>('')
  const [reallocationProjectsSum, setReallocationProjectsSum] = useState<number>(0)
  const [reallocationProjects, setReallocationProjects] = useState<ReallocationProjectPreview[]>([])
  const [sendEmail, setSendEmail] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  /** Steps left of a closeout that failed after some money was recorded. Confirm resumes here, so nothing is paid or moved twice. */
  const unfinished = useRef<{ allocId: string; steps: (() => Promise<void>)[] } | null>(null)

  /**
   * The investor's whole position: principal plus interest that has accrued and not been
   * paid out.
   *
   * This used to be `amountDue` alone. `amount_due` from the distributions RPC is
   * **interest only** — it never includes principal (example: principal $200,000,
   * amount_due $30,000.00). Since closing out reallocates this figure and then marks the
   * source allocation inactive, the principal was being dropped on the floor: a $200,000
   * position closed out as a $30,000 reallocation.
   */
  const sourcePrincipal = Number(selectedAllocation?.allocation_amount) || 0
  const sourceInterest = Math.max(0, selectedAllocation?.amountDue ?? 0)
  const totalAvailableBalance = useMemo(
    () => sourcePrincipal + sourceInterest,
    [sourcePrincipal, sourceInterest],
  )

  const [availableProjects, setAvailableProjects] = useState<Project[]>([])
  useEffect(() => {
    if (!currentProjectId) return
    let cancelled = false
    getProjects({ limit: 500 }).then((res) => {
      if (cancelled) return
      const list = res?.data ?? []
      setAvailableProjects(list.filter((p) => p.id !== currentProjectId))
    })
    return () => { cancelled = true }
    // Only refetch when the project (slider context) changes; getProjects is unstable and would cause a loop
    // eslint-disable-next-line react-hooks/exhaustive-deps -- currentProjectId is the only intended dependency
  }, [currentProjectId])

  // Track previous mode to prevent unnecessary updates
  const previousModeRef = useRef<AllocationMode | null>(null)

  ///////////////////////
  // Update input values based on selected allocation mode
  // Why: Automatically populate inputs with calculated values when mode changes
  // How: useEffect watches selectedAllocationMode and totalAvailableBalance, calculates values per mode
  useEffect(() => {
    // Skip if mode hasn't actually changed
    if (selectedAllocationMode === previousModeRef.current) {
      return
    }

    previousModeRef.current = selectedAllocationMode

    if (!selectedAllocationMode) {
      // Reset values when no mode is selected
      setDistributionAmount('')
      setReallocationAmount('')
      return
    }

    switch (selectedAllocationMode) {
      case 'full-distribution':
        // Full Distribution: All funds to distribution, none to re-allocation
        setDistributionAmount(totalAvailableBalance.toFixed(2))
        setReallocationAmount('0.00')
        break
      
      case 'full-reallocation':
        // Full Re-allocation: All funds to re-allocation, none to distribution
        setDistributionAmount('0.00')
        setReallocationAmount(totalAvailableBalance.toFixed(2))
        break
      
      case 'split-distribution':
        // Split Distribution: Divide funds equally between both
        const splitAmount = (totalAvailableBalance / 2).toFixed(2)
        setDistributionAmount(splitAmount)
        setReallocationAmount(splitAmount)
        break
    }
  }, [selectedAllocationMode, totalAvailableBalance])

  ///////////////////////
  // Determine disabled states based on allocation mode
  // Why: Prevent users from entering conflicting values based on selected mode
  // How: Check selectedAllocationMode and return boolean for each input
  const isDistributionDisabled = selectedAllocationMode === 'full-reallocation'
  const isReallocationDisabled = selectedAllocationMode === 'full-distribution'

  // Early return after all hooks have been called
  if (!selectedAllocation) {
    return null
  }


  /**
   * Cash out part of the position. Left on `/api/transactions` because the reallocate
   * route deliberately only moves money between projects; it does not pay investors.
   */
  const payOut = async (allocId: string, toOrgId: string, amount: number, today: string) => {
    const res = await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        allocation_id: allocId,
        to_org_id: toOrgId,
        amount,
        covered_amount: amount,
        transfer_date: today,
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error ?? 'Failed to create transaction')
  }

  /**
   * Moves the reallocated rows through the transactional endpoint.
   *
   * Each destination's amount is split pro-rata between principal and interest, in the
   * same ratio as the source position. The split matters because the destination accrues
   * on its principal share only — transferred interest must not itself earn interest.
   *
   * This replaces a client-side `createAllocation` loop with no transaction boundary,
   * which on a mid-loop failure left the source active and orphan destinations behind.
   */
  const reallocateRows = async (
    allocId: string,
    rows: ReallocationProjectPreview[],
    today: string,
  ) => {
    const principalRatio = totalAvailableBalance > 0 ? sourcePrincipal / totalAvailableBalance : 1
    const destinations = rows.map((row) => {
      const principal = Math.round(row.amount * principalRatio * 100) / 100
      return {
        project_id: row.projectId,
        principal,
        interest: Math.round((row.amount - principal) * 100) / 100,
      }
    })
    const res = await fetch(`/api/allocations/${allocId}/reallocate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destinations, date: today }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error ?? 'Failed to reallocate')
  }

  /** The hook returns null instead of throwing, so a failed update has to be raised here. */
  const settle = async (allocId: string, today: string) => {
    const updated = await updateAllocation(allocId, { status: 'inactive', inactive_date: today })
    if (!updated) throw new Error('Failed to settle the allocation')
  }

  const handleConfirm = async () => {
    if (!selectedAllocation || selectedAllocationMode == null) return
    const distNum = parseFloat(distributionAmount) || 0
    const toOrgId = selectedAllocation.investor_org_id
    const allocId = selectedAllocation.id
    const today = new Date().toISOString().slice(0, 10)
    setConfirmError(null)
    setConfirming(true)
    let steps: (() => Promise<void>)[] = []
    let completed = 0
    const isResuming = unfinished.current?.allocId === allocId
    try {
      const validRows = reallocationProjects.filter((p) => p.projectId && p.amount > 0)

      if (unfinished.current && isResuming) {
        steps = unfinished.current.steps
      } else if (selectedAllocationMode === 'full-distribution') {
        steps = [() => payOut(allocId, toOrgId, totalAvailableBalance, today), () => settle(allocId, today)]
      } else if (selectedAllocationMode === 'full-reallocation') {
        if (validRows.length === 0) throw new Error('Select at least one project with amount')
        // The route settles the source itself once everything has moved, so there is no
        // separate status update here — that is what makes the pair atomic.
        steps = [() => reallocateRows(allocId, validRows, today)]
      } else if (selectedAllocationMode === 'split-distribution') {
        const moved = validRows.reduce((sum, row) => sum + row.amount, 0)
        if (Math.abs(distNum + moved - totalAvailableBalance) > 0.02) {
          throw new Error('The payout and the project amounts must add up to the total available balance')
        }
        // Move first: the route only moves interest that is still unpaid, so a payout
        // recorded before it would make the move fail with the payout already saved.
        if (validRows.length > 0) steps.push(() => reallocateRows(allocId, validRows, today))
        if (distNum > 0) steps.push(() => payOut(allocId, toOrgId, distNum, today))
        steps.push(() => settle(allocId, today))
      }
      for (const step of steps) {
        await step()
        completed += 1
      }
      unfinished.current = null
      onSuccess?.()
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Something went wrong'
      const isPartlySaved = isResuming || completed > 0
      unfinished.current = isPartlySaved ? { allocId, steps: steps.slice(completed) } : null
      setConfirmError(isPartlySaved ? `${message}. The earlier steps were saved. Press Confirm again to finish the rest.` : message)
    } finally {
      setConfirming(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 p-4">
      {/* Summary Grid */}
      <InvestorSummaryGrid
        paidToDate={selectedAllocation?.paidToDate ?? null}
        amountDue={selectedAllocation?.amountDue ?? 0}
        totalAvailableBalance={totalAvailableBalance}
      />

      {/* Allocation Type Selector */}
      <AllocationTypeSelector
        selectedMode={selectedAllocationMode}
        onModeChange={setSelectedAllocationMode}
      />

      {/* Distribution Inputs */}
      <DistributionInputs
        distributionAmount={distributionAmount}
        reallocationAmount={reallocationAmount}
        onDistributionChange={setDistributionAmount}
        onReallocationChange={setReallocationAmount}
        isDistributionDisabled={isDistributionDisabled}
        isReallocationDisabled={isReallocationDisabled}
      />

    {/* Reallocation Projects - Only visible when NOT in full-distribution mode */}
    {selectedAllocationMode !== 'full-distribution' && selectedAllocationMode !== null && (
        <>
          <div className='flex flex-col gap-2'>
              <span className='text-xs text-foreground/70 dark:font-light'>Reallocation Projects</span>
              <div className='w-full bg-background/40 rounded-md p-4'>
                      <ReallocationProjects 
                        availableProjects={availableProjects} 
                        onAllocationsChange={setReallocationProjectsSum}
                        onProjectsChange={setReallocationProjects}
                      />
              </div>
          </div>

          {/* Difference Indicators */}
          <DifferenceIndicators
            distributionAmount={distributionAmount}
            reallocationAmount={reallocationAmount}
            totalAvailableBalance={totalAvailableBalance}
            reallocationProjectsSum={reallocationProjectsSum}
          />
        </>
    )}

      {/* Distribution Preview - Visible for all allocation types */}
      {selectedAllocationMode !== null && (
        <DistributionPreview
          distributionAmount={distributionAmount}
          reallocationAmount={reallocationAmount}
          reallocationProjects={reallocationProjects}
          onSendEmailChange={setSendEmail}
        />
      )}

      {confirmError && (
        <p className="text-sm text-destructive">{confirmError}</p>
      )}

      {/* Confirm Button */}
      {selectedAllocationMode !== null && (
        <PrimaryButton
          onClick={handleConfirm}
          disabled={confirming}
          className="w-full"
          variant="secondary"
        >
          {confirming ? 'Confirming…' : 'Confirm'}
        </PrimaryButton>
      )}

    </div>
  )
}

export default InvestorDetailSliderContent
