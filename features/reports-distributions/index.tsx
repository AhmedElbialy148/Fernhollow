'use client'

import PageHeader from '@/components/layout/page-header'
import React, { useEffect, useState, useRef, useCallback } from 'react'
import MonthlyDistributionsContent from './monthly-distributions-content'
import type { ScoreData } from '@/features/portfolio-project-board/types'
import ActionButtons from './components/action-buttons'
import TransactionFormSlider from './components/transaction-form-slider'
import RightSlider from '@/components/design/right-slider'
import {
  filterConfig as distributionsFilterConfig,
  MonthlyDistributionTableItem,
} from './config/table-config'
import ConfirmModal from '@/components/confirm-modal'
import { FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'
import { convertFilterToApiParams, getStringFilterParam, getNumberFilterParams, getDateFilterParams } from '@/lib/utils'
import { usePermissions } from '@/hooks/usePermissions'
import { ModuleKey } from '@/lib/constants'
import {
  ITEMS_PER_PAGE_OPTIONS,
  usePersistedItemsPerPage,
} from '@/features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page'

function distributionRowFromApi(row: {
  id: string
  company: string
  investor: string
  property: string
  type: string
  allocation_amount: number | null
  interestRate: number | null
  paidToDate: number | null
  amount: number
  accruedInterest: number | null
  noteMaturityDate: string | null
  status: string
  date: string
  investment_date?: string | null
  rowType?: "distribution" | "transaction" | "mortgage"
}): MonthlyDistributionTableItem {
  return {
    id: row.id,
    company: row.company,
    investor: row.investor,
    property: row.property,
    type: row.type,
    allocation_amount: row.allocation_amount ?? null,
    interestRate: row.interestRate ?? null,
    paidToDate: row.paidToDate ?? null,
    amount: row.amount,
    accruedInterest: row.accruedInterest ?? null,
    noteMaturityDate: row.noteMaturityDate ?? '',
    status: row.status,
    date: row.investment_date ?? row.date ?? '',
    rowType: row.rowType ?? 'distribution',
  }
}

const Index = () => {
  const { canCreate } = usePermissions()
  const hasCreate = canCreate(ModuleKey.MONTHLY_DISTRIBUTIONS)

  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [selectedDistribution, setSelectedDistribution] = useState<MonthlyDistributionTableItem | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showExportCSVModal, setShowExportCSVModal] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [isTransactionSliderOpen, setIsTransactionSliderOpen] = useState(false)

  const [data, setData] = useState<MonthlyDistributionTableItem[]>([])
  const [total, setTotal] = useState(0)
  /** Money out for the selected period, split by type. Null until the first load returns. */
  const [summary, setSummary] = useState<{
    investor_total?: number
    mortgage_total?: number
    grand_total?: number
    investor_count?: number
    mortgage_count?: number
  } | null>(null)
  const [page, setPage] = useState(1)
  const [monthFilter, setMonthFilter] = useState<string | null>(null)
  const [filters, setFilters] = useState<Record<string, unknown>>({})
  const [sort, setSort] = useState<string | undefined>(undefined)
  const [filterUniqueValues, setFilterUniqueValues] = useState<FilterUniqueValuesMap>({})

  const { itemsPerPage, onItemsPerPageChange: persistPageSize } = usePersistedItemsPerPage({
    options: ITEMS_PER_PAGE_OPTIONS,
  })

  const handleItemsPerPageChange = useCallback(
    (size: number) => {
      persistPageSize(size)
      setPage(1)
    },
    [persistPageSize],
  )

  const loadDistributions = useCallback(async (month: string | null, pageNum: number, filterParams?: Record<string, unknown>, sortParam?: string) => {
    setIsLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.set('page', String(pageNum))
      params.set('limit', String(itemsPerPage))
      if (month) params.set('month', month)
      if (sortParam !== undefined) params.set('sort', sortParam)
      const merged = filterParams ?? filters
      Object.entries(merged).forEach(([key, value]) => {
        if (value !== null && value !== undefined && value !== '') {
          if (Array.isArray(value)) {
            // One param per value: addresses and company names contain commas.
            value.forEach((item) => params.append(key, String(item)))
          } else {
            params.set(key, String(value))
          }
        }
      })
      const res = await fetch(`/api/allocations/distributions?${params.toString()}`)
      const json = await res.json()
      if (!res.ok) {
        setError(json?.error ?? 'Failed to load distributions')
        setData([])
        setTotal(0)
        return
      }
      const rows = (json.data ?? []).map(distributionRowFromApi)
      setData(rows)
      setTotal(json.total ?? 0)
      setSummary(json.summary ?? null)
      if (json.uniqueValues) setFilterUniqueValues(json.uniqueValues)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load distributions')
      setData([])
      setTotal(0)
    } finally {
      setIsLoading(false)
    }
  }, [itemsPerPage])

  const loadDistributionsRef = useRef(loadDistributions)
  loadDistributionsRef.current = loadDistributions

  useEffect(() => {
    loadDistributionsRef.current(monthFilter, page, filters, sort)
  }, [monthFilter, page, filters, sort, itemsPerPage])

  const handleIndependentDateFilterChange = useCallback((start: Date | null, end: Date | null) => {
    if (!start) {
      setMonthFilter(null)
    } else {
      const y = start.getFullYear()
      const m = String(start.getMonth() + 1).padStart(2, '0')
      setMonthFilter(`${y}-${m}`)
    }
    setPage(1)
  }, [])

  /**
   * Money going out for the selected period, split by what it is.
   * Investor and mortgage totals are separated so the two obligations are visible
   * at a glance without adding up rows. Totals cover the whole
   * filtered set, not the current page.
   */
  const scoreData: ScoreData[] = [
    {
      title: 'Total Investor Payments',
      description: `Due to investors in the selected period (${summary?.investor_count ?? 0} payment${(summary?.investor_count ?? 0) === 1 ? '' : 's'})`,
      value: Math.round(summary?.investor_total ?? 0),
      prefix: '$',
    },
    {
      title: 'Total Mortgage Payments',
      description: `Mortgage payments in the selected period (${summary?.mortgage_count ?? 0} propert${(summary?.mortgage_count ?? 0) === 1 ? 'y' : 'ies'})`,
      value: Math.round(summary?.mortgage_total ?? 0),
      prefix: '$',
    },
    {
      title: 'Total Going Out',
      description: 'Investor payments plus mortgages for the selected period',
      value: Math.round(summary?.grand_total ?? 0),
      prefix: '$',
    },
  ]

  const handlePageChange = useCallback((newPage: number) => {
    setPage(newPage)
  }, [])

  const handleSortChange = useCallback((sortSpec: string | undefined) => {
    setSort(sortSpec ?? undefined)
    setPage(1)
  }, [])

  const handleFilterApply = useCallback(
    (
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
      setFilters((prev) => {
        const newFilters = { ...prev }
        const customTextParam = columnConfig?.filterApiParams?.text
        const customNumberParams = columnConfig?.filterApiParams?.number
        const customDateParams = columnConfig?.filterApiParams?.date
        const paramNames = [
          customTextParam || getStringFilterParam(key),
          customNumberParams?.from || getNumberFilterParams(key)?.from,
          customNumberParams?.to || getNumberFilterParams(key)?.to,
          customDateParams?.start || getDateFilterParams(key)?.start,
          customDateParams?.end || getDateFilterParams(key)?.end,
        ].filter(Boolean) as string[]
        paramNames.forEach((paramName) => {
          if (paramName && newFilters[paramName] !== undefined) delete newFilters[paramName]
        })
        Object.entries(apiParams).forEach(([paramKey, value]) => {
          if (value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)) {
            newFilters[paramKey] = value
          }
        })
        return newFilters
      })
      setPage(1)
    },
    []
  )

  const handleExportCSV = () => {
    setExportError(null)
    setShowExportCSVModal(true)
  }

  const buildDistributionsQueryString = useCallback(
    (opts: { exportCsv: boolean }) => {
      const params = new URLSearchParams()
      if (opts.exportCsv) params.set('export_as', 'csv')
      else {
        params.set('page', String(page))
        params.set('limit', String(itemsPerPage))
      }
      if (monthFilter) params.set('month', monthFilter)
      if (sort !== undefined) params.set('sort', sort)
      const merged = filters
      Object.entries(merged).forEach(([key, value]) => {
        if (value !== null && value !== undefined && value !== '') {
          if (Array.isArray(value)) {
            // One param per value: addresses and company names contain commas.
            value.forEach((item) => params.append(key, String(item)))
          } else {
            params.set(key, String(value))
          }
        }
      })
      return params.toString()
    },
    [page, monthFilter, sort, filters, itemsPerPage],
  )

  const runExportCsv = useCallback(async () => {
    setExportLoading(true)
    setExportError(null)
    try {
      const qs = buildDistributionsQueryString({ exportCsv: true })
      const res = await fetch(`/api/allocations/distributions?${qs}`)
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}))
        setExportError((errJson as { error?: string }).error ?? res.statusText)
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'monthly-distributions.csv'
      a.click()
      URL.revokeObjectURL(url)
      setShowExportCSVModal(false)
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setExportLoading(false)
    }
  }, [buildDistributionsQueryString])

  const handleRowClick = (distribution: MonthlyDistributionTableItem) => {
    setSelectedDistribution(distribution)
    setIsPanelOpen(true)
  }

  const handleCellValueChange = (rowIndex: number, columnKey: string, newValue: unknown) => {
    setData((prevData) => {
      const updatedData = [...prevData]
      if (updatedData[rowIndex]) {
        updatedData[rowIndex] = {
          ...updatedData[rowIndex],
          [columnKey]: newValue,
        }
      }
      return updatedData
    })
  }

  return (
    <div className='flex-1 flex flex-col h-full w-full min-w-0 overflow-hidden relative'>
      <header className='absolute top-0 left-0 w-full lg:w-[calc(100%)] flex flex-col md:flex-row gap-4 p-4 border-b border-tertiary/10 items-center justify-between flex-shrink-0 bg-background/20 backdrop-blur-sm z-[50]'>
        <PageHeader />
        <ActionButtons onExportCSV={handleExportCSV} onNewTransaction={hasCreate ? () => setIsTransactionSliderOpen(true) : undefined} />
      </header>

      <div className='flex-1 overflow-y-auto flex pb-2 min-w-0 pt-[170px] lg:pt-[100px] w-full'>
        <div className='h-full w-full pr-2 pt-2 min-w-0'>
          <MonthlyDistributionsContent
            data={data}
            loading={isLoading}
            scoreData={scoreData}
            onRowClick={handleRowClick}
            onCellValueChange={handleCellValueChange}
            serverPagination={{
              total,
              page,
              limit: itemsPerPage,
              onPageChange: handlePageChange,
            }}
            filterConfig={{
              ...distributionsFilterConfig,
              itemsPerPage,
              itemsPerPageOptions: [...ITEMS_PER_PAGE_OPTIONS],
              onItemsPerPageChange: handleItemsPerPageChange,
            }}
            onIndependentDateFilterChange={handleIndependentDateFilterChange}
            filterUniqueValues={filterUniqueValues}
            onFilterApply={handleFilterApply}
            onSortChange={handleSortChange}
          />
        </div>
      </div>

      <RightSlider
        isOpen={isTransactionSliderOpen}
        onClose={() => setIsTransactionSliderOpen(false)}
        header="New Distribution"
        subHeader="Create a distribution"
      >
        <TransactionFormSlider
          onSuccess={() => {
            setIsTransactionSliderOpen(false)
            loadDistributionsRef.current(monthFilter, page, filters, sort)
          }}
          onCancel={() => setIsTransactionSliderOpen(false)}
        />
      </RightSlider>

      <ConfirmModal
        open={showExportCSVModal}
        onClose={() => {
          if (!exportLoading) {
            setShowExportCSVModal(false)
            setExportError(null)
          }
        }}
        title="Export distributions to CSV"
        description={
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              Download all rows that match your current month filter, column filters, and sort order
              (same rules as the table, not limited to this page).
            </p>
            <p className="text-foreground/80">Columns include company, investor, property, type, amounts, dates, and row type.</p>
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
