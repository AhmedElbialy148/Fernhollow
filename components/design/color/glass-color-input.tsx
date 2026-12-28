'use client'

import React, { useRef, useState, useEffect } from 'react'
import { HexAlphaColorPicker } from 'react-colorful'

type GlassColorInputProps = {
  label: string
  value?: string
  onChange: (value: string) => void
  required?: boolean
  size?: 'sm' | 'md'
  labelPosition?: 'top' | 'left'
  className?: string
}

const TRANSPARENT_SENTINEL = 'transparent'

const GlassColorInput = ({
  label,
  value,
  onChange,
  required = false,
  size = 'sm',
  labelPosition = 'top',
  className,
}: GlassColorInputProps) => {
  const [open, setOpen] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)

  const getDefaultHexForLabel = (text: string): string => {
    const lower = (text || '').toLowerCase()
    if (lower.includes('background')) return '#96a6cfff'
    if (lower.includes('text')) return '#000000ff'
    return '#000000ff'
  }

  const isTransparent = value === TRANSPARENT_SENTINEL
  const effective = (!isTransparent && value && value.trim()) || getDefaultHexForLabel(label)
  const isBackgroundField = (label || '').toLowerCase().includes('background')

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  const inputClass =
    'w-full rounded-md border border-foreground/10 bg-transparent dark:bg-[rgba(255,255,255,0.025)] backdrop-blur px-3 py-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-tertiary'

  const swatch = (
    <div ref={popoverRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={isTransparent}
        className="h-8 w-10 rounded border border-foreground/10 shrink-0 relative overflow-hidden"
        style={{
          backgroundColor: isTransparent ? 'transparent' : effective,
          backgroundImage: isTransparent
            ? 'linear-gradient(45deg, rgba(0,0,0,0.08) 25%, transparent 25%, transparent 75%, rgba(0,0,0,0.08) 75%), linear-gradient(45deg, rgba(0,0,0,0.08) 25%, transparent 25%, transparent 75%, rgba(0,0,0,0.08) 75%)'
            : undefined,
          backgroundSize: isTransparent ? '8px 8px' : undefined,
          backgroundPosition: isTransparent ? '0 0, 4px 4px' : undefined,
          boxShadow: '0 0 10px 0 rgba(0, 0, 0, 0.025)',
        }}
      />
      {open && !isTransparent && (
        <div className="absolute z-50 mt-2 p-3 rounded-lg border border-foreground/10 bg-background shadow-xl">
          <HexAlphaColorPicker color={effective} onChange={onChange} />
        </div>
      )}
    </div>
  )

  const textInput = (
    <input
      type="text"
      value={value ?? effective}
      onChange={(e) => onChange(e.target.value)}
      placeholder="#RRGGBBAA"
      disabled={isTransparent}
      className={`${inputClass} ${isTransparent ? 'opacity-50' : ''}`}
      style={{
        boxShadow: '0 0 10px 0 rgba(0, 0, 0, 0.025)',
      }}
    />
  )

  const transparentToggle = isBackgroundField ? (
    <label className="inline-flex items-center gap-1.5 text-xs text-foreground/70 shrink-0 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={isTransparent}
        onChange={(e) => onChange(e.target.checked ? TRANSPARENT_SENTINEL : getDefaultHexForLabel(label))}
        className="h-3.5 w-3.5"
      />
      None
    </label>
  ) : null

  return (
    <div className={className}>
      {labelPosition === 'top' ? (
        <>
          <label className="block text-sm font-medium mb-1">
            {label}
            {required && <span className="text-destructive ml-0.5">*</span>}
          </label>
          <div className="flex items-center gap-3">
            {swatch}
            {textInput}
            {transparentToggle}
          </div>
        </>
      ) : (
        <div className="flex items-center gap-3">
          <label className="text-md text-foreground/70 min-w-[120px]">
            {label}
            {required && <span className="text-destructive ml-0.5">*</span>}
          </label>
          {swatch}
          {textInput}
          {transparentToggle}
        </div>
      )}
    </div>
  )
}

export default GlassColorInput
