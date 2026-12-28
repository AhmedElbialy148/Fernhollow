'use client'

import React, { useMemo } from 'react'
import { usePathname } from 'next/navigation'
import { ScoreData } from './types'
import ScoreCards from '../../components/design/score-cards/score-cards'
import { FilteringWrapper } from '@/features/filtering-wrapper-multi-display/filtering-wrapper'
import type { FilterConfig, FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'
import { tableColumns, tableConfig, InvestorTableItem } from './config/table-config'

const InvestorsContent = ({ 
  data, 
  scoreData, 
  loading, 
  handleRowClick,
  onFilterApply,
  onSortChange,
  filterConfig,
  serverPagination,
  filterUniqueValues,
  serverSearchTerm,
  onServerSearchChange,
  serverSearchTotal,
}: { 
  data: InvestorTableItem[]
  scoreData: ScoreData[]
  loading: boolean
  handleRowClick: (investor: InvestorTableItem) => void
  onFilterApply?: (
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
  ) => void
  onSortChange?: (sortSpec: string | undefined) => void
  filterConfig: FilterConfig<InvestorTableItem>
  serverPagination?: { total: number; page: number; limit: number; onPageChange: (page: number) => void }
  filterUniqueValues?: FilterUniqueValuesMap
  serverSearchTerm?: string
  onServerSearchChange?: (term: string) => void
  serverSearchTotal?: number
}) => {
  const pathname = usePathname()
  
  // useMemo is beneficial when doing actual computation/transformation
  // Map User data to InvestorTableItem format
  // Note: totalInvested and projectNames (per org) come from the investors-with-facets API
  const tableData = useMemo<InvestorTableItem[]>(() => {
    return data.map((user) => {
      return {
        ...user,
      };
    });
  }, [data])


  return (
    <div className='w-full flex flex-col gap-4 h-full p-2 lg:p-0'>
      <ScoreCards scoreCardsConfig={scoreData} />

      <div className='flex-1 min-w-0 overflow-y-auto'>
        <FilteringWrapper
          key={pathname}
          data={tableData}
          columns={tableColumns}
          onRowClick={handleRowClick}
          filterConfig={filterConfig}
          tableConfig={{
            ...tableConfig,
            loading: loading,
          }}
          onFilterApply={onFilterApply}
          onSortChange={onSortChange}
          serverPagination={serverPagination}
          filterUniqueValues={filterUniqueValues ?? {}}
          serverSearchTerm={serverSearchTerm}
          onServerSearchChange={onServerSearchChange}
          serverSearchTotal={serverSearchTotal}
        />
      </div>
    </div>
  )
}

export default InvestorsContent
