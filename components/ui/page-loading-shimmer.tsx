'use client'

import React from 'react'
import { cn } from '@/lib/utils'

const shimmerBlock = 'rounded-lg bg-foreground/10 shimmer'

interface PageLoadingShimmerProps {
  className?: string
}

/**
 * Full-viewport skeleton with shimmer animation while permissions/session resolve.
 * Uses global `.shimmer` (see `app/globals.css`).
 */
export function PageLoadingShimmer({ className }: PageLoadingShimmerProps) {
  return (
    <div
      className={cn(
        'w-full min-h-screen bg-background/80 p-4 pt-6 md:p-6 md:pt-8',
        className,
      )}
      role="status"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-8">
        <header className="space-y-3">
          <div className={cn('h-9 w-48 max-w-[70%]', shimmerBlock)} />
          <div className={cn('h-4 w-80 max-w-full', shimmerBlock)} />
        </header>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={cn('h-24 sm:h-28', shimmerBlock)} />
          ))}
        </div>

        <div className="flex flex-col gap-4 rounded-xl border border-border/30 bg-muted/20 p-5 md:p-6">
          <div className={cn('h-5 w-40', shimmerBlock)} />
          <div className="space-y-3">
            {[100, 92, 88, 75, 60].map((width, i) => (
              <div
                key={i}
                className={cn('h-3.5', shimmerBlock)}
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className={cn('h-40', shimmerBlock)} />
          <div className={cn('h-40', shimmerBlock)} />
        </div>
      </div>
    </div>
  )
}

export default PageLoadingShimmer
