/**
 * dashboard Index (Container)
 * 
 * Purpose: Main entry point for the dashboard feature page
 * Used in: app/(root)/dashboard/page.tsx
 * Why: Owns the data-fetching lifecycle via TanStack Query + URL-driven filters,
 *      replaces the old FilteringWrapper approach with a cleaner separation:
 *      URL params → TanStack refetch → aggregated summary → presentational content
 * 
 * Steps:
 * 1. Wrap in QueryProvider (TanStack context)
 * 2. Read active filter selections from URL via useUrlFilters
 * 3. Fetch dashboard summary via useDashboardSummary (auto-refetches on filter change)
 * 4. Derive filter dropdown options from summary.tableRows
 * 5. Determine variant (full / limited) from user permissions
 * 6. Render: header → FiltersHeader → DashboardContent
 */

'use client'

import React, { useMemo, useState, Suspense } from 'react'
import PageHeader from '@/components/layout/page-header'
import { useAppSelector } from '@/lib/store/hooks'
import { isInternalLimitedDashboard } from '@/lib/utils'
import { FileText } from 'lucide-react'
import InstructionsModalListings from '@/components/design/InstructionsModalListings'

// TanStack Query plumbing
import {
  QueryProvider,
  useDashboardSummary,
  useDashboardFilterOptions,
} from './tanstack'
import type { DashboardFilters } from './tanstack'

// URL filter hook from the filters feature
import { useUrlFilters } from '@/features/filters-param/filtering-feature/hooks/useUrlFilters'

// Filter UI
import { FiltersHeader } from '@/features/filters-param/components/filters-header'
import { dashboardFiltersHeaderConfig } from './config/dashboard-filter-config'
import type { DashboardTableItem } from './config/dashboard-filter-config'
import type { SearchConfig } from '@/features/filters-param/filtering-feature/components/search-types'

// Feature components
import ActionButtons from './components/action-buttons'
import DashboardContent from './dashboard-content'
import { Loading } from '@/components/ui/loading'

//////////////////////////////////
// Search Config (required by FiltersHeader even though search is hidden)
//////////////////////////////////

const dashboardSearchConfig: SearchConfig<DashboardTableItem> = {
  searchableFields: ["company", "investor", "project"],
  placeholder: "Search...",
  minLength: 0,
}

//////////////////////////////////
// Inner Content — uses hooks that need QueryProvider context
//////////////////////////////////

/**
 * DashboardPageContent — the actual page body
 * WHY: Separated from the outer Index so it lives inside QueryProvider
 * HOW: Reads URL filters, feeds them to TanStack, renders filter UI + content
 */
function DashboardPageContent() {
  //////////////////////////////////////////////////////////////////////////
  // Read filter selections from URL search params
  // WHY: useUrlFilters gives us the current multi-select values per key
  // HOW: getList("company") returns string[] of selected company values
  //////////////////////////////////////////////////////////////////////////
  const { getList } = useUrlFilters()

  const filters: DashboardFilters = useMemo(() => ({
    company:  getList("company"),
    investor: getList("investor"),
    project:  getList("project"),
  }), [getList])

  // Clean empty arrays so TanStack query key stays stable when no filters active
  const activeFilters = useMemo<DashboardFilters | undefined>(() => {
    const hasCompany  = (filters.company?.length ?? 0) > 0
    const hasInvestor = (filters.investor?.length ?? 0) > 0
    const hasProject  = (filters.project?.length ?? 0) > 0
    if (!hasCompany && !hasInvestor && !hasProject) return undefined
    return {
      ...(hasCompany  ? { company:  filters.company }  : {}),
      ...(hasInvestor ? { investor: filters.investor } : {}),
      ...(hasProject  ? { project:  filters.project }  : {}),
    }
  }, [filters])

  //////////////////////////////////////////////////////////////////////////
  // Fetch aggregated summary via TanStack Query
  // WHY: When activeFilters changes the query key changes → auto refetch
  // HOW: useDashboardSummary wraps useQuery with the dashboard key factory
  //////////////////////////////////////////////////////////////////////////
  const { data: summary, isLoading } = useDashboardSummary(activeFilters)

  //////////////////////////////////////////////////////////////////////////
  // Derive filter dropdown options from the unfiltered tableRows
  // WHY: We need option labels + counts for the dropdown filters
  // HOW: Extracts unique values from summary.tableRows client-side
  //////////////////////////////////////////////////////////////////////////
  const filterConfigs = useDashboardFilterOptions(summary?.tableRows as DashboardTableItem[] | undefined)

  //////////////////////////////////////////////////////////////////////////
  // Determine dashboard variant based on user permissions
  // WHY: Limited roles (Project Manager, Realtor, Marketing) see fewer cards
  // HOW: Reads user + memberships from Redux, checks via utility
  //////////////////////////////////////////////////////////////////////////
  const sliceUser = useAppSelector((state) => state.user.user)
  const memberships = useAppSelector((state) => state.user.memberships)
  const userWithMemberships = useMemo(
    () => (sliceUser ? { ...sliceUser, org_memberships: memberships } : null),
    [sliceUser, memberships],
  )
  const dashboardContentVariant = useMemo(
    () => (isInternalLimitedDashboard(userWithMemberships) ? 'limited' : 'full'),
    [userWithMemberships],
  )

  //////////////////////////////////////////////////////////////////////////
  // Export PDF modal state
  //////////////////////////////////////////////////////////////////////////
  const [showExportPDFModal, setShowExportPDFModal] = useState(false)

  const handleExportPDF = () => {
    setShowExportPDFModal(true)
  }

  //////////////////////////////////////////////////////////////////////////
  // Render
  //////////////////////////////////////////////////////////////////////////
  return (
    <div className='flex-1 flex flex-col h-[100svh] w-full min-w-0 overflow-hidden relative'>
      {/* Fixed header */}
      <header className='absolute top-0 left-0 w-full lg:w-[calc(100%)] flex flex-col md:flex-row gap-4 p-4 border-b border-tertiary/10 items-center justify-between flex-shrink-0
      bg-background/20 backdrop-blur-sm z-[50]'>
        <PageHeader />
        <ActionButtons
          appfolioUrl="https://appfolio.com"
          quickbooksUrl="https://quickbooks.intuit.com"
          buildertrendUrl="https://buildertrend.net"
          onExportPDF={handleExportPDF}
        />
      </header>

      {/* Scrollable body */}
      <div className='flex-1 overflow-y-auto flex flex-col pb-0 min-w-0 pt-[70px] md:pt-[150px] lg:pt-[90px] w-full'>
        {/* Filter dropdowns */}
        <div className='px-4 pt-4'>
          <Suspense fallback={<div className="h-9 w-full rounded-md border bg-muted animate-pulse" />}>
            <FiltersHeader
              filters={filterConfigs}
              searchConfig={dashboardSearchConfig}
              config={dashboardFiltersHeaderConfig}
            />
          </Suspense>
        </div>

        {/* Dashboard content */}
        <div className='h-full w-full pr-2 pt-2 min-w-0 p-2'>
          {isLoading ? (
            <Loading message="Loading dashboard..." size="md" />
          ) : (
            <DashboardContent
              summary={summary ?? null}
              variant={dashboardContentVariant}
            />
          )}
        </div>
      </div>

      {/* Export PDF modal */}
      {showExportPDFModal && (
        <InstructionsModalListings
          height='h-screen lg:h-fit'
          showInstructionsModal={showExportPDFModal}
          setShowInstructionsModal={setShowExportPDFModal}
          headerText="Export Dashboard to PDF"
          descriptionText="Generate a PDF report of your dashboard data with current filters and settings applied."
          icon={<FileText className="w-full h-full text-foreground/10" />}
        >
          <div className="text-sm text-foreground/70 dark:text-foreground/50 mt-4">
            <p>The PDF export will include:</p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li>Portfolio performance timeline</li>
            </ul>
          </div>
        </InstructionsModalListings>
      )}
    </div>
  )
}

//////////////////////////////////
// Exported Index — wraps content with QueryProvider
//////////////////////////////////

/**
 * dashboard page entry point
 * WHY: QueryProvider must wrap all components that use useQuery
 * HOW: Thin wrapper that provides the TanStack QueryClient context
 */
const Index = () => {
  return (
    <QueryProvider>
      <DashboardPageContent />
    </QueryProvider>
  )
}

export default Index
