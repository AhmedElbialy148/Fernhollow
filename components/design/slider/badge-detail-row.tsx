import React from 'react'
import { badgeTextColor } from '@/components/design/colored-badge'

const DEFAULT_BG = '#96a6cf'
const DEFAULT_TEXT = '#000000'

interface BadgeDetailRowProps {
  label: string
  value?: string | { label: string; bg?: string | null; fg?: string | null } | null
  fallbackLabel?: string
}

/**
 * A detail row that renders the value as a colored badge.
 * Accepts either a plain string or an object with { label, bg, fg }.
 * Falls back to default colors when no colors are provided.
 */
const BadgeDetailRow = ({ label, value, fallbackLabel = 'N/A' }: BadgeDetailRowProps) => {
  let text: string
  let bg: string
  let fg: string

  if (!value) {
    text = fallbackLabel
    bg = DEFAULT_BG
    fg = DEFAULT_TEXT
  } else if (typeof value === 'string') {
    text = value
    bg = DEFAULT_BG
    fg = DEFAULT_TEXT
  } else {
    text = value.label || fallbackLabel
    bg = (value.bg && value.bg.trim()) || DEFAULT_BG
    fg = (value.fg && value.fg.trim()) || DEFAULT_TEXT
  }

  return (
    <div className="flex items-center justify-between px-3 py-2 hover:bg-foreground/5 transition-colors group">
      <span className="text-sm text-foreground group-hover:text-tertiary">{label}</span>
      <span
        className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border border-foreground/10 max-w-[60%] overflow-hidden"
        style={{ backgroundColor: bg, color: badgeTextColor(bg, fg) }}
        title={text}
      >
        <span className="truncate">{text}</span>
      </span>
    </div>
  )
}

export default BadgeDetailRow
