'use client'

import PageHeader from '@/components/layout/page-header'
import React, { useEffect, useState, useCallback, useRef } from 'react'
import ExpirationsContent from './expirations-content'
import ActionButtons from './components/action-buttons'
import ConfirmModal from '@/components/confirm-modal'
import { NoteExpirationTableItem } from './config/table-config'
import { useViewMode } from '@/hooks'
import { useAllocations } from '@/hooks'
import { FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'
import { convertFilterToApiParams, getStringFilterParam } from '@/lib/utils'
import {
  filterConfig as expirationsFilterConfig,
} from './config/table-config'
import {
  ITEMS_PER_PAGE_OPTIONS,
  usePersistedItemsPerPage,
} from '@/features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page'

/** Map API row (snake_case) to table item (camelCase) */
function mapFacetRowToTableItem(row: Record<string, unknown>): NoteExpirationTableItem {
  return {
    id: String(row.id ?? ''),
    company: String(row.company ?? 'N/A'),
    investor: String(row.investor ?? 'N/A'),
    property: String(row.property ?? 'N/A'),
    invAmount: Number(row.inv_amount ?? 0),
    rate: Number(row.rate ?? 0),
    expirationDate: row.expiration_date != null ? String(row.expiration_date) : '',
    daysUntilExpiration: row.days_until_expiration != null ? Number(row.days_until_expiration) : null,
    contactInfo: String(row.contact_info ?? 'N/A'),
  }
}

const Index = () => {
  const allocationsHook = useAllocations()
  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [selectedExpiration, setSelectedExpiration] = useState<NoteExpirationTableItem | null>(null)

  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showExportCSVModal, setShowExportCSVModal] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const [data, setData] = useState<NoteExpirationTableItem[]>([])
  const [filters, setFilters] = useState<Record<string, any>>({})
  const [sort, setSort] = useState<string | undefined>(undefined)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [filterUniqueValues, setFilterUniqueValues] = useState<FilterUniqueValuesMap>({})
  const [searchTerm, setSearchTerm] = useState('')

  const { itemsPerPage, onItemsPerPageChange: persistPageSize } = usePersistedItemsPerPage({
    options: ITEMS_PER_PAGE_OPTIONS,
  })

  const handleItemsPerPageChange = useCallback(
    (size: number) => {
      persistPageSize(size)
      setPage(1)
      loadExpirationsRef.current({ page: 1, limit: size })
    },
    [persistPageSize],
  )

  const globalSearchServerSide = expirationsFilterConfig?.globalSearchServerSide ?? false
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loadExpirationsRef = useRef<(filterParams?: Record<string, any>) => Promise<void>>(null!)
  const SEARCH_DEBOUNCE_MS = 300

  const { viewMode, handleViewModeChange } = useViewMode({
    viewOne: 'table',
    viewTwo: 'calendar'
  })

  const loadExpirations = async (filterParams?: Record<string, any>) => {
    setIsLoading(true)
    setError(null)

    const currentFilters = filterParams?.filters ?? filters
    const limit =
      filterParams && typeof filterParams.limit === 'number' ? filterParams.limit : itemsPerPage
    const params: Record<string, any> = {
      report: 'expirations',
      limit,
      page: filterParams?.page ?? page,
      sort: filterParams?.sort ?? (sort ?? undefined),
      ...currentFilters,
    }
    if (filterParams?.search !== undefined) params.search = filterParams.search || undefined
    else if (globalSearchServerSide && searchTerm.trim()) params.search = searchTerm.trim()
    if (params.filters) delete params.filters

    try {
      const response = await allocationsHook.getAllWithFacets(params)
      if (response) {
        const rawData = (response.data ?? []) as Record<string, unknown>[]
        setData(rawData.map(mapFacetRowToTableItem))
        if (response.uniqueValues) setFilterUniqueValues(response.uniqueValues)
        if (typeof response.total === 'number') setTotal(response.total)
        if (filterParams?.page != null) setPage(filterParams.page)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expirations')
      console.error('Error loading expirations:', err)
    } finally {
      setIsLoading(false)
    }
  }
  loadExpirationsRef.current = loadExpirations

  useEffect(() => {
    loadExpirations()
  }, [])

  const handleServerSearchChange = useCallback((term: string) => {
    setSearchTerm(term)
    if (!globalSearchServerSide) return
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    searchDebounceRef.current = setTimeout(() => {
      loadExpirationsRef.current({ search: term || undefined, page: 1 })
      searchDebounceRef.current = null
    }, SEARCH_DEBOUNCE_MS)
  }, [globalSearchServerSide])

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    }
  }, [])

  const handleSortChange = (sortSpec: string | undefined) => {
    setSort(sortSpec ?? undefined)
    setPage(1)
    loadExpirations({ sort: sortSpec ?? undefined, page: 1 })
  }

  const handleFilterApply = (
    key: string,
    items: string[],
    type: string,
    columnConfig?: {
      filterApiParams?: {
        text?: string
        number?: { from: string; to: string }
        date?: { start: string; end: string }
        isArray?: boolean
        valueField?: 'id' | 'item'
      }
    }
  ) => {
    const apiParams = convertFilterToApiParams(key, items, type, columnConfig)
    const newFilters = { ...filters }
    const customTextParam = columnConfig?.filterApiParams?.text
    const paramNames = [customTextParam || getStringFilterParam(key)].filter(Boolean) as string[]
    if (columnConfig?.filterApiParams?.date) {
      paramNames.push(columnConfig.filterApiParams.date.start, columnConfig.filterApiParams.date.end)
    }
    paramNames.forEach((paramName) => {
      if (paramName && newFilters[paramName] !== undefined) delete newFilters[paramName]
    })
    Object.keys(apiParams).forEach((paramKey) => {
      const value = apiParams[paramKey]
      if (
        value !== null &&
        value !== undefined &&
        value !== '' &&
        !(Array.isArray(value) && value.length === 0)
      ) {
        newFilters[paramKey] = value
      }
    })
    setFilters(newFilters)
    setPage(1)
    loadExpirations({ filters: newFilters, page: 1 })
  }

  const handleExportCSV = () => {
    setExportError(null)
    setShowExportCSVModal(true)
  }

  const buildExpirationsExportParams = useCallback((): Record<string, unknown> => {
    const params: Record<string, unknown> = {
      report: 'expirations',
      sort: sort || undefined,
      ...filters,
    }
    if (globalSearchServerSide && searchTerm.trim()) params.search = searchTerm.trim()
    return params
  }, [sort, filters, globalSearchServerSide, searchTerm])

  const runExportCsv = useCallback(async () => {
    setExportLoading(true)
    setExportError(null)
    try {
      const result = await allocationsHook.exportAsCsv(buildExpirationsExportParams() as Record<string, any>)
      if (result.ok && result.blob) {
        const url = URL.createObjectURL(result.blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'note-expirations.csv'
        a.click()
        URL.revokeObjectURL(url)
        setShowExportCSVModal(false)
      } else {
        setExportError(result.error ?? 'Export failed')
      }
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setExportLoading(false)
    }
  }, [allocationsHook, buildExpirationsExportParams])

  const handleRowClick = (expiration: NoteExpirationTableItem) => {
    setSelectedExpiration(expiration)
    setIsPanelOpen(true)
  }

  return (
    <div className='flex-1 flex flex-col h-full w-full min-w-0 overflow-hidden relative'>
      <header className='absolute top-0 left-0 w-full lg:w-[calc(100%)] flex flex-col md:flex-row gap-4 p-4 border-b border-tertiary/10 items-center justify-between flex-shrink-0 bg-background/20 backdrop-blur-sm z-[50]'>
        <PageHeader />
        <ActionButtons onExportCSV={handleExportCSV} />
      </header>

      <div className='flex-1 overflow-y-auto flex pb-2 min-w-0 pt-[120px] lg:pt-[100px] w-full'>
        <div className='h-full w-full pr-2 pt-2 min-w-0'>
          <ExpirationsContent
            data={data}
            loading={isLoading}
            handleRowClick={handleRowClick}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            onFilterApply={handleFilterApply}
            onSortChange={handleSortChange}
            filterConfig={{
              ...expirationsFilterConfig,
              itemsPerPage,
              itemsPerPageOptions: [...ITEMS_PER_PAGE_OPTIONS],
              onItemsPerPageChange: handleItemsPerPageChange,
            }}
            serverPagination={{
              total,
              page,
              limit: itemsPerPage,
              onPageChange: (p: number) => {
                setPage(p)
                loadExpirations({ page: p })
              },
            }}
            filterUniqueValues={filterUniqueValues}
            serverSearchTerm={globalSearchServerSide ? searchTerm : undefined}
            onServerSearchChange={globalSearchServerSide ? handleServerSearchChange : undefined}
            serverSearchTotal={globalSearchServerSide ? total : undefined}
          />
        </div>
      </div>

      <ConfirmModal
        open={showExportCSVModal}
        onClose={() => {
          if (!exportLoading) {
            setShowExportCSVModal(false)
            setExportError(null)
          }
        }}
        title="Export note expirations to CSV"
        description={
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              Download all rows that match your current search, column filters, and sort order
              (same rules as the table, not limited to this page).
            </p>
            <p className="text-foreground/80">
              Columns include company, investor, property, investment amount, rate, expiration date, days until expiration, and contact info.
            </p>
            {exportError ? <p className="text-destructive">{exportError}</p> : null}
          </div>
        }
        confirmLabel="Download CSV"
        cancelLabel="Cancel"
        onConfirm={runExportCsv}
        loading={exportLoading}
      />
    </div>
  )
}

export default Index
