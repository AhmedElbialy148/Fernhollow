import React from 'react'
import { badgeTextColor } from '@/components/design/colored-badge'

type ColorRowFieldProps = {
  label?: string
  bg?: string | null
  text?: string | null
}

const DEFAULT_BG = '#96a6cf'

const ColorRowField = ({ label = 'Color', bg, text }: ColorRowFieldProps) => {
  const background = (bg && bg.trim()) || DEFAULT_BG
  const color = badgeTextColor(background, text)

  return (
    <div className="flex items-center justify-between px-3 py-2 hover:bg-foreground/5 transition-colors group">
      <span className="text-sm text-foreground group-hover:text-tertiary">{label}</span>
      <span
        className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border border-foreground/10"
        style={{ backgroundColor: background, color }}
      >
        Badge
      </span>
    </div>
  )
}

export default ColorRowField

