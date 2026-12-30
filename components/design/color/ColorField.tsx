'use client'

import React from 'react'
import { badgeTextColor } from '@/components/design/colored-badge'

type ColorFieldProps = {
  title: string
  bg?: string | null
  text?: string | null
  className?: string
}

const DEFAULT_BG = '#96a6cf'

export default function ColorField({ title, bg, text, className }: ColorFieldProps) {
  const background = (bg && bg.trim()) || DEFAULT_BG
  const color = badgeTextColor(background, text)

  return (
    <div className={className}>
      <p className="text-md text-foreground/70">{title}</p>
      <div className="mt-1">
        <span
          className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium border border-foreground/10"
          style={{ backgroundColor: background, color }}
        >
          Badge
        </span>
      </div>
    </div>
  )
}

