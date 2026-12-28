'use client'

import React from 'react'
import { FilteringWrapper } from '@/features/filtering-wrapper-multi-display/filtering-wrapper'
import { tableColumns, tableConfig, NewsletterTrackerTableItem } from './config/table-config'
import type { FilterConfig, FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'

export interface NewsletterTrackerContentProps {
  data: NewsletterTrackerTableItem[]
  loading: boolean
  onRowClick?: (item: NewsletterTrackerTableItem) => void
  onFilterApply?: (key: string, items: string[], type: string, columnConfig?: { filterApiParams?: { text?: string; number?: { from: string; to: string }; date?: { start: string; end: string }; isArray?: boolean; valueField?: 'id' | 'item' } }) => void
  onSortChange?: (sortSpec: string | undefined) => void
  filterConfig: FilterConfig<NewsletterTrackerTableItem>
  serverPagination?: { total: number; page: number; limit: number; onPageChange: (page: number) => void }
  filterUniqueValues?: FilterUniqueValuesMap
  serverSearchTerm?: string
  onServerSearchChange?: (term: string) => void
  serverSearchTotal?: number
}

const NewsletterTrackerContent = ({
  data,
  loading,
  onRowClick,
  onFilterApply,
  onSortChange,
  filterConfig,
  serverPagination,
  filterUniqueValues,
  serverSearchTerm,
  onServerSearchChange,
  serverSearchTotal,
}: NewsletterTrackerContentProps) => {
  return (
    <div className='w-full flex flex-col gap-6 h-full p-2 lg:p-0'>
      <div className='flex-1 min-w-0 overflow-auto'>
        <FilteringWrapper
          data={data}
          columns={tableColumns}
          onRowClick={onRowClick}
          filterConfig={filterConfig}
          tableConfig={{
            ...tableConfig,
            loading: loading,
          }}
          onFilterApply={onFilterApply}
          onSortChange={onSortChange}
          serverPagination={serverPagination}
          filterUniqueValues={filterUniqueValues}
          serverSearchTerm={serverSearchTerm}
          onServerSearchChange={onServerSearchChange}
          serverSearchTotal={serverSearchTotal}
        />
      </div>
    </div>
  )
}

export default NewsletterTrackerContent
