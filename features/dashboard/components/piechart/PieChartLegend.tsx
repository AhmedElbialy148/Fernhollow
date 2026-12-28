/**
 * Pie Chart Legend Component
 *
 * Purpose: Displays legend labels with colored circles and text
 * Used in: PieChartContainer
 * Why: Provides consistent legend display for pie chart labels
 */

import React from 'react'

export interface PieChartLegendItem {
  label: string
  color: string
  /** Optional slice value (e.g. count) shown after the label. */
  value?: number
}

interface PieChartLegendProps {
  items: PieChartLegendItem[]
  className?: string
  layout?: 'grid' | 'flex-row' | 'single-column'
  onItemHover?: (index: number | null) => void
  /**
   * Toggles a series or slice in and out of the chart, the way Chart.js's own legend does.
   * When supplied the items become buttons; without it they stay inert labels.
   */
  onItemToggle?: (index: number) => void
  /** Indices currently hidden, rendered muted and struck through. */
  hiddenIndices?: number[]
  /** Formats the trailing value. Defaults to a plain count. */
  formatValue?: (value: number) => string
}

export default function PieChartLegend({
  items,
  className = '',
  layout = 'grid',
  onItemHover,
  onItemToggle,
  hiddenIndices = [],
  formatValue,
}: PieChartLegendProps) {
  const containerClasses =
    layout === 'flex-row'
      ? `flex flex-row flex-wrap items-center gap-2 md:gap-3 ${className}`
      : layout === 'single-column'
      ? `flex flex-col items-stretch w-full gap-1 ${className}`
      : `grid grid-cols-1 sm:grid-cols-2 items-center w-full gap-2 ${className}`

  return (
    <div className={containerClasses}>
      {items.map((item, index) => {
        const hidden = hiddenIndices.includes(index)
        const interactive = onItemToggle != null
        return (
          <div
            key={index}
            role={interactive ? 'button' : undefined}
            tabIndex={interactive ? 0 : undefined}
            aria-pressed={interactive ? !hidden : undefined}
            title={interactive ? (hidden ? `Show ${item.label}` : `Hide ${item.label}`) : undefined}
            onClick={interactive ? () => onItemToggle(index) : undefined}
            onKeyDown={
              interactive
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onItemToggle(index)
                    }
                  }
                : undefined
            }
            // Hover highlighting is suppressed while hidden — there is nothing on the
            // canvas to highlight.
            onMouseEnter={onItemHover && !hidden ? () => onItemHover(index) : undefined}
            onMouseLeave={onItemHover ? () => onItemHover(null) : undefined}
            className={`flex items-center gap-2 p-0 relative overflow-hidden rounded-xl transition-opacity ${
              interactive
                ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                : 'cursor-default'
            } ${hidden ? 'opacity-40' : ''} ${layout === 'flex-row' ? 'px-2 py-1' : 'py-1 px-2'}`}
          >

              <div
                className='absolute inset-0 opacity-10 dark:opacity-20 rounded-xl'
                style={{ backgroundColor: hidden ? 'transparent' : item.color }}
              />
              <div
                className='absolute inset-0 opacity-30 dark:opacity-10 rounded-xl'
                style={{ border: `1px solid ${item.color}` }}
              />

            {/* Colored Circle — hollow when the series is hidden. */}
            <div
              className="w-2 h-2 md:w-3 md:h-3 rounded-full flex-shrink-0"
              style={{
                backgroundColor: hidden ? 'transparent' : item.color,
                border: hidden ? `1.5px solid ${item.color}` : undefined,
              }}
            />
            {/* Label Text */}
            <span
              className={`relative z-[1] min-w-0 flex-1 break-words text-left text-[10px] leading-snug ${
                hidden ? 'line-through' : ''
              }`}
              style={{
                color: hidden ? 'hsl(var(--muted-foreground))' : item.color,
                fontWeight: '500',
              }}
            >
              {item.label}
              {item.value !== undefined && item.value !== null && !Number.isNaN(item.value) ? (
                <span
                  className={`font-semibold tabular-nums ${
                    hidden ? 'text-muted-foreground' : 'text-foreground/90'
                  }`}
                >
                  {' '}
                  ({formatValue ? formatValue(item.value) : item.value})
                </span>
              ) : null}
            </span>
          </div>
        )
      })}
    </div>
  )
}
