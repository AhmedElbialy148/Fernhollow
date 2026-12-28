'use client'

import React, { useMemo } from 'react'
import { FilteringWrapper } from '@/features/filtering-wrapper-multi-display/filtering-wrapper'
import { tableColumns, tableConfig, NoteExpirationTableItem } from './config/table-config'
import type { FilterConfig, FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'
import { LayoutDashboard, Table } from 'lucide-react'

const ExpirationsContent = ({
  data,
  loading,
  handleRowClick,
  viewMode,
  onViewModeChange,
  onFilterApply,
  onSortChange,
  filterConfig,
  serverPagination,
  filterUniqueValues,
  serverSearchTerm,
  onServerSearchChange,
  serverSearchTotal,
}: {
  data: NoteExpirationTableItem[]
  loading: boolean
  handleRowClick: (item: NoteExpirationTableItem) => void
  viewMode: number
  onViewModeChange: (value: number) => void
  onFilterApply?: (key: string, items: string[], type: string, columnConfig?: { filterApiParams?: { text?: string; number?: { from: string; to: string }; date?: { start: string; end: string }; isArray?: boolean; valueField?: 'id' | 'item' } }) => void
  onSortChange?: (sortSpec: string | undefined) => void
  filterConfig: FilterConfig<NoteExpirationTableItem>
  serverPagination?: { total: number; page: number; limit: number; onPageChange: (page: number) => void }
  filterUniqueValues?: FilterUniqueValuesMap
  serverSearchTerm?: string
  onServerSearchChange?: (term: string) => void
  serverSearchTotal?: number
}) => {

  // useMemo is beneficial when doing actual computation/transformation
  // Transform expiration data for both table and calendar display
  // Calendar expects: startDate, endDate, and name
  // Table can use the original fields, but we add calendar fields for calendar view
  const tableData = useMemo(() => {
    return data.map(item => ({
      ...item,
      startDate: `${item.expirationDate}T00:00:00.000Z`,
      endDate: `${item.expirationDate}T00:00:00.000Z`,
      name: `${item.investor} - ${typeof item.property === 'object' ? item.property.label : item.property}`,
    }))
  }, [data])

  // View toggle configuration
  const viewToggleConfig = {
    value: viewMode,
    optionOne: 'Table',
    optionTwo: 'Calendar',
    iconOne: Table,
    iconTwo: LayoutDashboard,
    onChange: (value: number) => {
      onViewModeChange(value)
      console.log('View mode changed to:', value === 0 ? 'Table' : 'Calendar')
    },
    disabled: false,
    className: 'w-[230px]'
  }

  // Calendar configuration
  const calendarConfig = {
    startDateKey: "startDate",
    endDateKey: "endDate",
    nameKey: "name",
    onProjectClick: (project: any) => {
      // Find the original expiration item from the data
      const expirationItem = data.find(item => item.id === project.id)
      if (expirationItem) {
        handleRowClick(expirationItem)
      }
    },
    limitStartDate: undefined,
    limitEndDate: undefined
  }

  return (
    <div className='w-full flex flex-col gap-6 h-full p-2 lg:p-0'>
      <div className='flex-1 min-w-0 overflow-auto'>
        <FilteringWrapper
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
          filterUniqueValues={filterUniqueValues}
          serverSearchTerm={serverSearchTerm}
          onServerSearchChange={onServerSearchChange}
          serverSearchTotal={serverSearchTotal}
          viewToggleConfig={viewToggleConfig}
          calendarConfig={calendarConfig}
        />
      </div>
    </div>
  )
}

export default ExpirationsContent
