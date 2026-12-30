'use client'

import React, { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import type { DashboardFilters } from '../tanstack'

const FILTER_LABELS: Record<string, string> = { company: 'Company', investor: 'Investor', project: 'Project' }

/**
 * Report heading shown only on paper, where the filter bar is hidden. Also sets the page title
 * while printing, because browsers use it as the PDF file name.
 *
 * The date lives here, not in the page: re-rendering the page would restart the bar chart's
 * animation and the browser would capture it empty.
 */
export default function PrintHeader({ filters }: { filters?: DashboardFilters }) {
  const [printedAt, setPrintedAt] = useState('')
  const active = Object.entries(filters ?? {}).filter(([, values]) => values?.length)

  useEffect(() => {
    let title: string | null = null

    const beforePrint = () => {
      const now = new Date()
      const pad = (n: number) => String(n).padStart(2, '0')
      title ??= document.title
      document.title = `Fernhollow Dashboard ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
      // The browser captures the page as soon as this handler returns.
      flushSync(() => setPrintedAt(now.toLocaleDateString('en-US', { dateStyle: 'long' })))
    }
    const afterPrint = () => {
      if (title !== null) document.title = title
      title = null
    }

    window.addEventListener('beforeprint', beforePrint)
    window.addEventListener('afterprint', afterPrint)
    return () => {
      window.removeEventListener('beforeprint', beforePrint)
      window.removeEventListener('afterprint', afterPrint)
      afterPrint()
    }
  }, [])

  return (
    <div className='hidden print:block mb-4 border-b border-foreground/20 pb-3'>
      <div className='flex items-end justify-between'>
        <div>
          <p className='text-xs text-foreground/60'>Fernhollow Property Group</p>
          <h1 className='text-2xl font-bold'>Portfolio Dashboard</h1>
        </div>
        <p className='text-xs text-foreground/60'>{printedAt}</p>
      </div>
      <p className='mt-2 text-xs text-foreground/70'>
        {active.length === 0
          ? 'All companies, investors and projects'
          : active.map(([key, values]) => `${FILTER_LABELS[key] ?? key}: ${values!.join(', ')}`).join(' | ')}
      </p>
    </div>
  )
}
