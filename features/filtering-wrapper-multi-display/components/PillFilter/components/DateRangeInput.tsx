/**
 * DateRangeInput Component
 * 
 * Purpose: Reusable date range input component (from MM DD YYYY to MM DD YYYY)
 * Used in: TableFilterList for date field filtering
 * Why: Provides theme-aware date range inputs that update pending selections
 */

'use client'

import React, { useState, useEffect } from 'react'

interface DateParts {
  month: string
  day: string
  year: string
}

interface DateRangeInputProps {
  startDate?: string // MM-DD-YYYY format
  endDate?: string // MM-DD-YYYY format
  onChange: (start: string, end: string) => void
}

export function DateRangeInput({ startDate = '', endDate = '', onChange }: DateRangeInputProps) {
  // Normalize month/day from "01" to "1" so user can keep typing (e.g. "1" then "3" → "13")
  const parseParts = (dateStr: string): DateParts => {
    if (!dateStr) return { month: '', day: '', year: '' }
    const parts = dateStr.split('-')
    const month = parts[0] || ''
    const day = parts[1] || ''
    const year = parts[2] || ''
    // Treat "00" as empty so we don't show "0" when the other field was padded to 00
    const norm = (s: string) =>
      !s || s === '00' ? '' : String(parseInt(s, 10))
    return {
      month: norm(month),
      day: norm(day),
      year
    }
  }

  const [startDateParts, setStartDateParts] = useState<DateParts>(() => parseParts(startDate))
  const [endDateParts, setEndDateParts] = useState<DateParts>(() => parseParts(endDate))

  useEffect(() => {
    setStartDateParts(parseParts(startDate))
  }, [startDate])

  useEffect(() => {
    setEndDateParts(parseParts(endDate))
  }, [endDate])

  // Combine date parts into MM-DD-YYYY format (don't pad empty to "00" so sync doesn't overwrite other fields)
  const formatDateString = (parts: DateParts): string => {
    if (!parts.month && !parts.day && !parts.year) return ''
    const month = parts.month ? parts.month.padStart(2, '0') : ''
    const day = parts.day ? parts.day.padStart(2, '0') : ''
    return `${month}-${day}-${parts.year}`
  }

  // Handle input changes
  const handleInputChange = (
    part: 'month' | 'day' | 'year',
    value: string,
    dateType: 'start' | 'end'
  ) => {
    // Only allow numbers
    if (value !== '' && !/^\d+$/.test(value)) return
    // Apply specific validations (only range-check when value is complete so "0" → "01" works)
    if (part === 'month') {
      if (value.length > 2) return
      if (value.length === 2) {
        const monthNum = parseInt(value, 10)
        if (monthNum < 1 || monthNum > 12) return
      }
    } else if (part === 'day') {
      if (value.length > 2) return
      if (value.length === 2) {
        const dayNum = parseInt(value, 10)
        if (dayNum < 1 || dayNum > 31) return
      }
    } else if (part === 'year') {
      if (value.length > 4) return
    }

    // Update the appropriate date part
    if (dateType === 'start') {
      const newParts = { ...startDateParts, [part]: value }
      setStartDateParts(newParts)
      onChange(formatDateString(newParts), formatDateString(endDateParts))
    } else {
      const newParts = { ...endDateParts, [part]: value }
      setEndDateParts(newParts)
      onChange(formatDateString(startDateParts), formatDateString(newParts))
    }
  }

  return (
    <div className="w-full space-y-3">
      {/* From Date */}
      <div>
        <label className="block text-xs text-muted-foreground mb-1.5">From</label>
        <div className="flex gap-2">
          <div className="w-1/3">
            <input
              type="text"
              placeholder="MM"
              className="w-full p-2 text-xs border border-border rounded text-center bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-tertiary focus:border-tertiary"
              value={startDateParts.month}
              onChange={(e) => handleInputChange('month', e.target.value, 'start')}
              maxLength={2}
            />
            <div className="text-[10px] text-muted-foreground text-center mt-1">Month</div>
          </div>
          <div className="w-1/3">
            <input
              type="text"
              placeholder="DD"
              className="w-full p-2 text-xs border border-border rounded text-center bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-tertiary focus:border-tertiary"
              value={startDateParts.day}
              onChange={(e) => handleInputChange('day', e.target.value, 'start')}
              maxLength={2}
            />
            <div className="text-[10px] text-muted-foreground text-center mt-1">Day</div>
          </div>
          <div className="w-1/3">
            <input
              type="text"
              placeholder="YYYY"
              className="w-full p-2 text-xs border border-border rounded text-center bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-tertiary focus:border-tertiary"
              value={startDateParts.year}
              onChange={(e) => handleInputChange('year', e.target.value, 'start')}
              maxLength={4}
            />
            <div className="text-[10px] text-muted-foreground text-center mt-1">Year</div>
          </div>
        </div>
      </div>

      {/* To Date */}
      <div>
        <label className="block text-xs text-muted-foreground mb-1.5">To</label>
        <div className="flex gap-2">
          <div className="w-1/3">
            <input
              type="text"
              placeholder="MM"
              className="w-full p-2 text-xs border border-border rounded text-center bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-tertiary focus:border-tertiary"
              value={endDateParts.month}
              onChange={(e) => handleInputChange('month', e.target.value, 'end')}
              maxLength={2}
            />
            <div className="text-[10px] text-muted-foreground text-center mt-1">Month</div>
          </div>
          <div className="w-1/3">
            <input
              type="text"
              placeholder="DD"
              className="w-full p-2 text-xs border border-border rounded text-center bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-tertiary focus:border-tertiary"
              value={endDateParts.day}
              onChange={(e) => handleInputChange('day', e.target.value, 'end')}
              maxLength={2}
            />
            <div className="text-[10px] text-muted-foreground text-center mt-1">Day</div>
          </div>
          <div className="w-1/3">
            <input
              type="text"
              placeholder="YYYY"
              className="w-full p-2 text-xs border border-border rounded text-center bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-tertiary focus:border-tertiary"
              value={endDateParts.year}
              onChange={(e) => handleInputChange('year', e.target.value, 'end')}
              maxLength={4}
            />
            <div className="text-[10px] text-muted-foreground text-center mt-1">Year</div>
          </div>
        </div>
      </div>
    </div>
  )
}
