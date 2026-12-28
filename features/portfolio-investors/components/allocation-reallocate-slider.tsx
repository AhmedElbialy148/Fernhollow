'use client'

/**
 * Reallocate a single investor position into one or more other projects, without closing
 * the source project.
 *
 * Mirrors the Distribution & Reallocation popup reached from the project slider's "Close
 * Project" button, with three differences that were the point of the request:
 *
 *  - it is scoped to **one investor's allocation**, opened from the investor page
 *  - principal and accrued interest are shown and moved **separately**, where the popup
 *    only ever exposed a single fused `amountDue`
 *  - the source project stays open; nothing here changes a project status
 *
 * All writes go through `POST /api/allocations/[id]/reallocate`, which is transactional and
 * writes the audit row. This component never calls the generic allocation CRUD endpoints.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Building2, Plus, Trash2 } from 'lucide-react'
import DropdownSelect from '@/components/design/multi-select-2/dropdown-select'
import type { DropdownItem } from '@/components/design/multi-select-2/utils/types'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { useProjects } from '@/hooks'
import type { Allocation } from '@/lib/types'
import { formatCurrency } from '@/utils/formatters'

/** Cents tolerance, matching the server's own check so the UI cannot disagree with it. */
const EPSILON = 0.01

interface DestinationRow {
  /** Stable across re-renders so React keys survive reordering. */
  key: string
  projectId: string
  principal: string
  interest: string
}

interface AllocationReallocateSliderProps {
  allocation: Allocation
  onClose: () => void
  onSuccess: () => void
}

function emptyRow(index: number): DestinationRow {
  return { key: `row-${index}-${Math.random().toString(36).slice(2, 8)}`, projectId: '', principal: '', interest: '' }
}

const num = (v: string): number => {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

export function AllocationReallocateSlider({
  allocation,
  onClose,
  onSuccess,
}: AllocationReallocateSliderProps) {
  const { getAll: getProjects } = useProjects()
  const [projects, setProjects] = useState<DropdownItem[]>([])
  const [rows, setRows] = useState<DestinationRow[]>([emptyRow(0)])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /**
   * What is actually available to move. Principal is the position; interest is what has
   * accrued and not yet been paid out — the same figure the investor row shows.
   */
  const availablePrincipal = Number(allocation.allocation_amount) || 0
  const availableInterest = Math.max(
    0,
    Number(allocation.accrued_interest ?? allocation.accrued_interest_gross ?? 0) || 0,
  )

  useEffect(function loadDestinationProjects() {
    let cancelled = false
    getProjects({ limit: 500 }).then((res) => {
      if (cancelled) return
      const items = (res?.data ?? [])
        // The source project is not a destination — moving to itself is a no-op that would
        // still churn the accrual basis.
        .filter((p) => p.id !== allocation.project_id)
        .map((p) => ({ id: p.id, label: p.address, value: p.id }))
      setProjects(items)
    })
    return () => {
      cancelled = true
    }
    // getProjects is recreated each render by the hook, so depending on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- project_id is the only real input
  }, [allocation.project_id])

  const principalMoved = useMemo(() => rows.reduce((s, r) => s + num(r.principal), 0), [rows])
  const interestMoved = useMemo(() => rows.reduce((s, r) => s + num(r.interest), 0), [rows])

  const principalRemaining = availablePrincipal - principalMoved
  const interestRemaining = availableInterest - interestMoved

  const validation = useMemo(() => {
    if (principalMoved + interestMoved <= 0) return 'Enter an amount to move.'
    if (principalMoved > availablePrincipal + EPSILON) return 'Principal exceeds the position.'
    if (interestMoved > availableInterest + EPSILON) return 'Interest exceeds what has accrued.'
    const filled = rows.filter((r) => num(r.principal) + num(r.interest) > 0)
    if (filled.some((r) => !r.projectId)) return 'Every row with an amount needs a project.'
    if (filled.length === 0) return 'Enter an amount to move.'
    const ids = filled.map((r) => r.projectId)
    if (new Set(ids).size !== ids.length) return 'Each destination project can only appear once.'
    return null
  }, [rows, principalMoved, interestMoved, availablePrincipal, availableInterest])

  const update = useCallback((key: string, patch: Partial<DestinationRow>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }, [])

  /** Fills the first row with everything, the common "move the whole position" case. */
  const moveAll = useCallback(() => {
    setRows((prev) => {
      const [first, ...rest] = prev
      return [
        { ...first, principal: availablePrincipal.toFixed(2), interest: availableInterest.toFixed(2) },
        ...rest.map((r) => ({ ...r, principal: '', interest: '' })),
      ]
    })
  }, [availablePrincipal, availableInterest])

  const submit = useCallback(async () => {
    if (validation) return
    setSubmitting(true)
    setError(null)
    try {
      const destinations = rows
        .filter((r) => r.projectId && num(r.principal) + num(r.interest) > 0)
        .map((r) => ({ project_id: r.projectId, principal: num(r.principal), interest: num(r.interest) }))

      const res = await fetch(`/api/allocations/${allocation.id}/reallocate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destinations, date: new Date().toISOString().slice(0, 10) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Reallocation failed')
      onSuccess()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setSubmitting(false)
    }
  }, [rows, validation, allocation.id, onSuccess])

  return (
    <div className="flex flex-col gap-5 p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Reallocate position</h3>
        <p className="mt-1 text-xs text-foreground/60">
          Moves this investor&apos;s money to other projects.{' '}
          <span className="text-foreground/80">{allocation.project?.address ?? 'The source project'}</span>{' '}
          stays open, and its other investors are unaffected.
        </p>
      </div>

      {/* Principal and interest are deliberately separate: the whole point of the request
          was to move accrued interest along with principal, or independently of it. */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Principal', value: availablePrincipal },
          { label: 'Accrued interest', value: availableInterest },
          { label: 'Total', value: availablePrincipal + availableInterest },
        ].map((card) => (
          <div key={card.label} className="rounded-md border border-foreground/10 bg-background/40 p-3">
            <div className="text-[11px] uppercase tracking-wide text-foreground/50">{card.label}</div>
            <div className="mt-1 text-sm font-semibold text-foreground">{formatCurrency(card.value)}</div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-foreground/70">Destinations</span>
        <button
          type="button"
          onClick={moveAll}
          className="text-xs text-tertiary hover:underline"
        >
          Move everything
        </button>
      </div>

      <div className="flex flex-col gap-3">
        {rows.map((row) => (
          <div key={row.key} className="rounded-md border border-foreground/10 p-3">
            <div className="flex flex-col gap-2">
              <DropdownSelect
                icon={Building2}
                buttonText={projects.find((p) => p.value === row.projectId)?.label ?? 'Select project'}
                items={projects}
                selectedItems={projects.filter((p) => p.value === row.projectId)}
                onSelectionChange={(sel: DropdownItem[]) => {
                  if (sel.length > 0) update(row.key, { projectId: sel[0].value })
                }}
                searchable
                singleChoice
                hideTopButtons
                showCheckboxes={false}
                maxHeight="260px"
                width="100%"
                searchPlaceholder="Search projects..."
                selectedText="project"
              />
              <div className="flex items-end gap-2">
                <GlassInput
                  value={row.principal}
                  onChange={(e) => update(row.key, { principal: e.target.value })}
                  placeholder="0.00"
                  label="Principal"
                  type="number"
                  theme="dark"
                  size="sm"
                  labelPosition="top"
                  required={false}
                />
                <GlassInput
                  value={row.interest}
                  onChange={(e) => update(row.key, { interest: e.target.value })}
                  placeholder="0.00"
                  label="Interest"
                  type="number"
                  theme="dark"
                  size="sm"
                  labelPosition="top"
                  required={false}
                />
                {rows.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remove destination"
                    onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                    className="mb-1 rounded p-1.5 text-foreground/50 hover:bg-foreground/10 hover:text-foreground"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setRows((prev) => [...prev, emptyRow(prev.length)])}
        className="flex items-center gap-1.5 self-start text-xs text-tertiary hover:underline"
      >
        <Plus className="h-3.5 w-3.5" /> Add another project
      </button>

      {/* Running remainder, so a split is reconciled before it is submitted rather than
          rejected by the server afterwards. */}
      <div className="rounded-md border border-foreground/10 bg-background/40 p-3 text-xs">
        <div className="flex justify-between">
          <span className="text-foreground/60">Principal left in {allocation.project?.address ?? 'source'}</span>
          <span className={principalRemaining < -EPSILON ? 'text-red-500' : 'text-foreground'}>
            {formatCurrency(principalRemaining)}
          </span>
        </div>
        <div className="mt-1 flex justify-between">
          <span className="text-foreground/60">Accrued interest left</span>
          <span className={interestRemaining < -EPSILON ? 'text-red-500' : 'text-foreground'}>
            {formatCurrency(interestRemaining)}
          </span>
        </div>
        <p className="mt-2 text-[11px] text-foreground/50">
          Interest moved travels with the money but does not earn interest itself — the new
          position keeps accruing on its principal only.
        </p>
      </div>

      {(validation || error) && (
        <p className={`text-xs ${error ? 'text-red-500' : 'text-amber-500'}`}>{error ?? validation}</p>
      )}

      <div className="flex justify-end gap-2">
        <PrimaryButton onClick={onClose} size="sm" variant="secondary">
          Cancel
        </PrimaryButton>
        <PrimaryButton
          onClick={submit}
          size="sm"
          variant="primary"
          disabled={submitting || validation != null}
        >
          {submitting ? 'Reallocating…' : 'Reallocate'}
        </PrimaryButton>
      </div>
    </div>
  )
}

export default AllocationReallocateSlider
