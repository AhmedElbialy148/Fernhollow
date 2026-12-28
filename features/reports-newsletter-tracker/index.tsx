'use client'

import PageHeader from '@/components/layout/page-header'
import React, { useEffect, useState, useRef, useCallback } from 'react'
import NewsletterTrackerContent from './newsletter-tracker-content'
import ActionButtons from './components/action-buttons'
import { NewsletterTrackerTableItem } from './config/table-config'
import { useAllocations } from '@/hooks'
import { FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'
import { convertFilterToApiParams, getStringFilterParam } from '@/lib/utils'
import {
  filterConfig as newsletterFilterConfig,
} from './config/table-config'
import {
  ITEMS_PER_PAGE_OPTIONS,
  usePersistedItemsPerPage,
} from '@/features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page'

const Index = () => {
  const allocationsHook = useAllocations()
  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [selectedSubscriber, setSelectedSubscriber] = useState<NewsletterTrackerTableItem | null>(null)

  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [exportLoading, setExportLoading] = useState(false)

  const [data, setData] = useState<NewsletterTrackerTableItem[]>([])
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
      loadSubscribersRef.current({ page: 1, limit: size })
    },
    [persistPageSize],
  )

  const globalSearchServerSide = newsletterFilterConfig?.globalSearchServerSide ?? false
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loadSubscribersRef = useRef<(filterParams?: Record<string, any>) => Promise<void>>(null!)
  const SEARCH_DEBOUNCE_MS = 300

  const loadSubscribers = async (filterParams?: Record<string, any>) => {
    setIsLoading(true)
    setError(null)

    const currentFilters = filterParams?.filters ?? filters
    const limit =
      filterParams && typeof filterParams.limit === 'number' ? filterParams.limit : itemsPerPage
    const params: Record<string, any> = {
      limit,
      page: filterParams?.page ?? page,
      sort: filterParams?.sort ?? (sort || undefined),
      ...currentFilters,
    }
    if (filterParams?.search !== undefined) params.search = filterParams.search || undefined
    else if (globalSearchServerSide && searchTerm.trim()) params.search = searchTerm.trim()
    if (params.filters) delete params.filters

    try {
      const response = await allocationsHook.getAllWithFacets(params)
      if (response) {
        setData(response.data as NewsletterTrackerTableItem[])
        if (response.uniqueValues) setFilterUniqueValues(response.uniqueValues)
        if (typeof response.total === 'number') setTotal(response.total)
        if (filterParams?.page != null) setPage(filterParams.page)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load subscribers')
      console.error('Error loading subscribers:', err)
    } finally {
      setIsLoading(false)
    }
  }
  loadSubscribersRef.current = loadSubscribers

  useEffect(() => {
    loadSubscribers()
  }, [])

  const handleServerSearchChange = useCallback((term: string) => {
    setSearchTerm(term)
    if (!globalSearchServerSide) return
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    searchDebounceRef.current = setTimeout(() => {
      loadSubscribersRef.current({ search: term || undefined, page: 1 })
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
    loadSubscribers({ sort: sortSpec ?? undefined, page: 1 })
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
    loadSubscribers({ filters: newFilters, page: 1 })
  }

  const handleExportCSV = async () => {
    setExportLoading(true)
    try {
      const params: Record<string, any> = {
        sort: sort || undefined,
        ...filters,
      }
      if (globalSearchServerSide && searchTerm.trim()) params.search = searchTerm.trim()
      const result = await allocationsHook.exportAsCsv(params)
      if (result.ok && result.blob) {
        const url = URL.createObjectURL(result.blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'newsletter-subscribers.csv'
        a.click()
        URL.revokeObjectURL(url)
      } else {
        setError(result.error ?? 'Export failed')
      }
    } finally {
      setExportLoading(false)
    }
  }

  const handleRowClick = (subscriber: NewsletterTrackerTableItem) => {
    setSelectedSubscriber(subscriber)
    setIsPanelOpen(true)
  }

  return (
    <div className='flex-1 flex flex-col h-full w-full min-w-0 overflow-hidden relative'>
      <header className='absolute top-0 left-0 w-full lg:w-[calc(100%)] flex flex-col md:flex-row gap-4 p-4 border-b border-tertiary/10 items-center justify-between flex-shrink-0 bg-background/20 backdrop-blur-sm z-[50]'>
        <PageHeader />
        <ActionButtons onExportCSV={handleExportCSV} exportLoading={exportLoading} />
      </header>

      <div className='flex-1 overflow-y-auto flex pb-2 min-w-0 pt-[170px] lg:pt-[100px] w-full'>
        <div className='h-full w-full pr-2 pt-2 min-w-0'>
          <NewsletterTrackerContent
            data={data}
            loading={isLoading}
            onRowClick={handleRowClick}
            onFilterApply={handleFilterApply}
            onSortChange={handleSortChange}
            filterConfig={{
              ...newsletterFilterConfig,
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
                loadSubscribers({ page: p })
              },
            }}
            filterUniqueValues={filterUniqueValues}
            serverSearchTerm={globalSearchServerSide ? searchTerm : undefined}
            onServerSearchChange={globalSearchServerSide ? handleServerSearchChange : undefined}
            serverSearchTotal={globalSearchServerSide ? total : undefined}
          />
        </div>
      </div>
    </div>
  )
}

export default Index
