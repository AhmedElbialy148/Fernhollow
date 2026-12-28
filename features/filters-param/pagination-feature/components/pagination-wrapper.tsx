/**
 * Pagination Wrapper Component
 * 
 * Purpose: Client component wrapper for pagination that uses useUrlPagination hook
 * Used in: RSC pages that need pagination functionality
 * Why: RSC pages can't use hooks directly, so this wrapper provides the client-side logic
 */

'use client'

import React from 'react'
import { useUrlPagination } from '../hooks'
import { PaginationButtons, PaginationInfo } from './index'
import type { PaginationConfig } from '../types'

interface PaginationWrapperProps {
  /**
   * Total number of items
   */
  totalItems: number
  
  /**
   * Optional pagination configuration
   */
  config?: PaginationConfig
  
  /**
   * Optional CSS classes
   */
  className?: string

  /**
   * Show text display
   */
  textDisplay?: boolean
}

/**
 * Pagination wrapper component that integrates with URL state
 * WHY: Provides complete pagination UI with URL state management
 * HOW: Uses useUrlPagination hook and renders PaginationInfo and PaginationButtons
 */
export function PaginationWrapper({
  totalItems,
  config,
  className,
  textDisplay = false
}: PaginationWrapperProps) {
  const { page, limit, setPage, calculatePagination } = useUrlPagination(config)
  const paginationInfo = calculatePagination(totalItems)

  return (
    <div className={className}>
      <div className="flex items-center justify-between">
        <PaginationInfo
          startItem={paginationInfo.startItem}
          endItem={paginationInfo.endItem}
          totalItems={totalItems}
        />
        <PaginationButtons
          currentPage={page}
          totalPages={paginationInfo.totalPages}
          onPageChange={setPage}
          textDisplay={textDisplay}
        />
      </div>
    </div>
  )
}
