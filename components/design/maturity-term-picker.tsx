'use client'

/**
 * Maturity date field with quick term presets.
 *
 * Saves scrolling a date picker to land two years out. Picking a term
 * computes the date from the investment date; the result stays editable, and editing it by
 * hand clears the preset selection rather than silently disagreeing with it.
 */

import React, { useCallback, useMemo } from 'react'
import GlassInput from '@/components/design/glass-input'

/** Offered terms, in months. `null` is the Custom escape hatch. */
const TERMS: { label: string; months: number | null }[] = [
  { label: '6 mo', months: 6 },
  { label: '1 yr', months: 12 },
  { label: '2 yr', months: 24 },
  { label: '3 yr', months: 36 },
  { label: 'Custom', months: null },
]

/**
 * Maturity for a term measured from `startDate`, as `YYYY-MM-DD`.
 *
 * Fernhollow's convention: a 2-year note dated
 * 2025-09-12 matures **2027-09-11** — the note runs to midnight the day before the
 * anniversary, so the stored date is one day short of it.
 *
 * Day-of-month is clamped so 31 January + 1 month lands on the last day of February
 * rather than rolling into March.
 */
export function maturityFromTerm(startDate: string, months: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate.slice(0, 10))
  if (!m) return null
  const [, y, mo, d] = m
  const year = Number(y)
  const monthIndex = Number(mo) - 1
  const day = Number(d)

  const target = new Date(Date.UTC(year, monthIndex + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  const anniversary = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDay)),
  )
  // Expires midnight the day before the anniversary.
  anniversary.setUTCDate(anniversary.getUTCDate() - 1)
  return anniversary.toISOString().slice(0, 10)
}

interface MaturityTermPickerProps {
  /** Current maturity, `YYYY-MM-DD` or empty. */
  value: string
  onChange: (next: string) => void
  /** Term start. Presets are disabled without one — there is nothing to count from. */
  investmentDate: string
  label?: string
  /** Extra guidance under the field. */
  hint?: string
}

export function MaturityTermPicker({
  value,
  onChange,
  investmentDate,
  label = 'Maturity Date',
  hint,
}: MaturityTermPickerProps) {
  const hasStart = /^\d{4}-\d{2}-\d{2}/.test(investmentDate ?? '')

  /** Which preset, if any, the current value corresponds to — so it reads as selected. */
  const activeMonths = useMemo(() => {
    if (!hasStart || !value) return null
    for (const t of TERMS) {
      if (t.months != null && maturityFromTerm(investmentDate, t.months) === value) return t.months
    }
    return null
  }, [value, investmentDate, hasStart])

  const applyTerm = useCallback(
    (months: number | null) => {
      if (months == null) {
        onChange('')
        return
      }
      const next = maturityFromTerm(investmentDate, months)
      if (next) onChange(next)
    },
    [investmentDate, onChange],
  )

  return (
    <div className="flex flex-col gap-1">
      <GlassInput
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="YYYY-MM-DD"
        label={label}
        type="date"
        theme="dark"
        size="sm"
        labelPosition="top"
        required={false}
      />
      <div className="flex flex-wrap gap-1">
        {TERMS.map((t) => {
          const isActive = t.months != null && t.months === activeMonths
          return (
            <button
              key={t.label}
              type="button"
              disabled={t.months != null && !hasStart}
              onClick={() => applyTerm(t.months)}
              title={
                t.months != null && !hasStart
                  ? 'Set an investment date first'
                  : t.months != null
                    ? `Mature ${t.label} after the investment date`
                    : 'Clear and enter a date manually'
              }
              className={`rounded border px-2 py-0.5 text-[11px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                isActive
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-foreground/20 bg-muted text-foreground hover:bg-muted/70'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>
      {hint && <p className="text-[11px] text-foreground/50">{hint}</p>}
    </div>
  )
}

export default MaturityTermPicker
