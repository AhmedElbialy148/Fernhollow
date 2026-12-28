'use client'

import React from 'react'
import GlassColorInput from '@/components/design/color/glass-color-input'

export interface ConfigurationFormColorFieldsProps {
  colorBg: string | undefined
  colorText: string | undefined
  onColorBgChange: (value: string | undefined) => void
  onColorTextChange: (value: string | undefined) => void
  className?: string
}

/** Shared background + text color pickers for admin configuration add/edit forms. */
export function ConfigurationFormColorFields({
  colorBg,
  colorText,
  onColorBgChange,
  onColorTextChange,
  className = '',
}: ConfigurationFormColorFieldsProps) {
  return (
    <div className={className ? `flex flex-col gap-4 ${className}` : 'flex flex-col gap-4'}>
      <p className="text-sm text-foreground/70 pb-2 border-b border-foreground/10">Badge</p>
      <GlassColorInput label="Background Color" value={colorBg} onChange={onColorBgChange} />
      <GlassColorInput label="Text Color" value={colorText} onChange={onColorTextChange} />
    </div>
  )
}
