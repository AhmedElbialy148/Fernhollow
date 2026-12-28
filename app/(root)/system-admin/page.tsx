'use client'

import PageHeader from '@/components/layout/page-header'
import CsvImportPageContent from '@/features/system-admin/csv-import-page-content'
import { useAppSelector } from '@/lib/store/hooks'
import { isSystemAdminEmail } from '@/lib/utils'
import React from 'react'

export default function SystemAdminPage() {
  const user = useAppSelector((state) => state.user.user)
  const allowed = isSystemAdminEmail(user?.email ?? null)

  return (
    <div className="relative flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
      <header
        className="flex flex-shrink-0 flex-col items-center justify-between gap-4 border-b border-tertiary/10 bg-background/20 p-4 backdrop-blur-sm md:flex-row"
      >
        <PageHeader />
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
        {!allowed ? (
          <p className="text-sm text-muted-foreground">
            You do not have access to this page.
          </p>
        ) : (
          <CsvImportPageContent />
        )}
      </div>
    </div>
  )
}
