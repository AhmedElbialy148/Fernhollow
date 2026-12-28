/**
 * A form field that displays a value without allowing edits.
 *
 * Exists so the three field types in a slider — {@link GlassInput}, `DropdownSelect` and
 * this — share one label style, one control height and one label-to-control gap. Before
 * this component each read-only value was an ad-hoc `div` with `py-2`, which rendered 8px
 * shorter than the inputs beside it and broke the alignment of every grid row it appeared in.
 *
 * Use it for values that are deliberately not editable in this context (a project that can
 * only change via Reallocate, a maturity date that now lives on the investor), not for
 * disabled inputs — a disabled input reads as "temporarily unavailable", this reads as
 * "shown for reference".
 */

import React from 'react'

/** Matches DropdownSelect's trigger and GlassInput's `min-h-[46px]`. */
const CONTROL_HEIGHT = 'min-h-[46px]'

interface ReadOnlyFieldProps {
  label: string
  /** Rendered inside the control box. Falsy values fall back to `placeholder`. */
  value?: React.ReactNode
  /** Shown when `value` is empty. */
  placeholder?: string
  /** Guidance rendered under the control, e.g. where to go to change the value. */
  hint?: React.ReactNode
  /** `title` tooltip on the label. */
  title?: string
  className?: string
}

export default function ReadOnlyField({
  label,
  value,
  placeholder = 'Not set',
  hint,
  title,
  className = '',
}: ReadOnlyFieldProps) {
  const isEmpty = value === null || value === undefined || value === ''

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label title={title} className="block text-xs text-foreground/60">
        {label}
      </label>
      {/*
        `truncate` keeps the box exactly one line tall. Without it a long value — a full
        street address is the common case — wraps to two lines and the field grows past its
        grid-row partner, which is the misalignment this component exists to prevent. The
        full text stays reachable through the native `title` tooltip.
      */}
      <div
        title={typeof value === 'string' ? value : undefined}
        className={`${CONTROL_HEIGHT} flex items-center rounded-sm border border-foreground/10
          bg-foreground/[0.03] dark:bg-[rgba(255,255,255,0.015)]
          px-3 py-2 text-sm text-foreground`}
      >
        {isEmpty ? (
          <span className="text-foreground/40">{placeholder}</span>
        ) : (
          <span className="min-w-0 truncate">{value}</span>
        )}
      </div>
      {hint && <p className="text-[11px] text-foreground/50">{hint}</p>}
    </div>
  )
}
