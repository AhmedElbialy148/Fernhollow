'use client'

import React from 'react'
import { usePathname } from 'next/navigation'
import { FilteringWrapper } from '@/features/filtering-wrapper-multi-display/filtering-wrapper'
import ScoreCards from '@/components/design/score-cards/score-cards'
import type { ScoreData } from '@/features/portfolio-project-board/types'
import { tableColumns, tableConfig, MonthlyDistributionTableItem } from './config/table-config'
import type { FilterConfig, FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'

export interface MonthlyDistributionsContentProps {
  data: MonthlyDistributionTableItem[]
  loading: boolean
  /** Period totals split by type; rendered as score cards above the table. */
  scoreData?: ScoreData[]
  onRowClick?: (item: MonthlyDistributionTableItem) => void
  onCellValueChange?: (rowIndex: number, columnKey: string, newValue: any) => void
  serverPagination?: { total: number; page: number; limit: number; onPageChange: (page: number) => void }
  onIndependentDateFilterChange?: (start: Date | null, end: Date | null) => void
  filterUniqueValues?: FilterUniqueValuesMap
  onFilterApply?: (key: string, items: string[], type: string, columnConfig?: Record<string, unknown>) => void
  onSortChange?: (sortSpec: string | undefined) => void
  filterConfig: FilterConfig<MonthlyDistributionTableItem>
}

const MonthlyDistributionsContent = ({
  data,
  loading,
  scoreData,
  onRowClick,
  onCellValueChange,
  serverPagination,
  onIndependentDateFilterChange,
  filterUniqueValues,
  onFilterApply,
  onSortChange,
  filterConfig,
}: MonthlyDistributionsContentProps) => {
  const pathname = usePathname();

  return (
    <div className='w-full flex flex-col gap-6 h-full p-2 lg:p-0'>
      {scoreData && scoreData.length > 0 && <ScoreCards scoreCardsConfig={scoreData} />}
      <div className='flex-1 min-w-0 overflow-auto'>
        <FilteringWrapper
          key={pathname}
          data={data}
          columns={tableColumns}
          onRowClick={onRowClick}
          onCellValueChange={onCellValueChange}
          filterConfig={filterConfig}
          tableConfig={{
            ...tableConfig,
            loading: loading,
          }}
          isItemLoading={loading}
          serverPagination={serverPagination}
          onIndependentDateFilterChange={onIndependentDateFilterChange}
          filterUniqueValues={filterUniqueValues}
          onFilterApply={onFilterApply}
          onSortChange={onSortChange}
        />
      </div>
    </div>
  )
}

export default MonthlyDistributionsContent
