'use client'

import type { ProjectStatus } from '@/lib/types'
import React, { useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import { ScoreData } from './types'
import ScoreCards from '../../components/design/score-cards/score-cards'
import { FilteringWrapper } from '@/features/filtering-wrapper-multi-display/filtering-wrapper'
import type { KanbanUpdateContext } from '@/features/filtering-wrapper-multi-display/features/kanban/types/kanban-types'
import type { SubheadingsUpdateContext } from '@/features/filtering-wrapper-multi-display/features/subheadings/dnd'
import {
  buildManualSortUpsertRowsFromGrouped,
  getAffectedColumnKeys,
} from '@/features/filtering-wrapper-multi-display/features/kanban/utils/manual_sorting'
import { FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'
import { tableColumns, tableConfig, filterConfig, ProjectBoardTableItem } from './config/table-config'
import { BetweenHorizonalStart, CheckCircle, LayoutDashboard } from 'lucide-react'
import { useProjects } from '@/hooks'
import { capitalizeAllFirstLetters } from '@/lib/utils'
import { projectStatusHexColors } from '@/utils/projects/project-status-utils'
import KanbanProjectCard from './components/kanban-project-card'
import { mapApiProjectsToBoardItems } from './utils/map-api-project-to-board-item'

interface ProjectBoardContentProps {
  data: ProjectBoardTableItem[];
  scoreData: ScoreData[];
  loading: boolean;
  setSelectedProject: (project: ProjectBoardTableItem) => void;
  setIsPanelOpen: (isOpen: boolean) => void;
  handleRowClick: (project: ProjectBoardTableItem) => void;
  onDataUpdate: (updatedData: ProjectBoardTableItem[]) => void;
  viewMode: number;
  onViewModeChange: (value: number) => void;
  onFilterApply?: (key: string, items: string[], type: string, columnConfig?: { filterApiParams?: { text?: string; number?: { from: string; to: string }; date?: { start: string; end: string }; isArray?: boolean; valueField?: 'id' | 'item' } }) => void;
  onSortChange?: (sortSpec: string | undefined) => void;
  serverPagination?: { total: number; page: number; limit: number; onPageChange: (page: number) => void };
  filterUniqueValues?: FilterUniqueValuesMap;
  onSubheadingsDragEnd?: (updatedData: ProjectBoardTableItem[]) => void;
  loadingProjectIds?: string[];
  serverSearchTerm?: string;
  onServerSearchChange?: (term: string) => void;
  serverSearchTotal?: number;
  /** Ordered pipeline for Kanban / grouped columns (`project_status_id` keys). */
  statusPipeline: ProjectStatus[];
  /** When false, the Kanban "add item" affordance is hidden. */
  canCreateProject?: boolean;
}

const ProjectBoardContent = ({
  data,
  scoreData,
  loading,
  setSelectedProject,
  setIsPanelOpen,
  handleRowClick,
  onDataUpdate,
  viewMode,
  onViewModeChange,
  onFilterApply,
  onSortChange,
  serverPagination,
  filterUniqueValues = {},
  onSubheadingsDragEnd,
  loadingProjectIds = [],
  serverSearchTerm,
  onServerSearchChange,
  serverSearchTotal,
  statusPipeline,
  canCreateProject = true,
}: ProjectBoardContentProps) => {
  const pathname = usePathname()
  const projectsHook = useProjects()
  const [kanbanManualSortIds, setKanbanManualSortIds] = useState<string[]>([])

  const pipelineSorted = useMemo(
    () => [...statusPipeline].sort((a, b) => a.sort_order - b.sort_order),
    [statusPipeline]
  )

  const kanbanColumnsFromPipeline = useMemo(
    () =>
      pipelineSorted.map((s) => {
        const hex = projectStatusHexColors[s.name.trim().toLowerCase()]
        const countBadgeColors =
          s.color_bg || s.color_text || hex
            ? {
                bg: s.color_bg ?? hex?.bg ?? '#e5e7eb',
                text: s.color_text ?? hex?.text ?? '#111827',
              }
            : undefined
        return {
          key: s.id,
          label: capitalizeAllFirstLetters(s.name),
          icon:
            s.name.trim().toLowerCase() === 'sold' ? (
              <CheckCircle className="h-4 w-4" aria-hidden />
            ) : undefined,
          countBadgeColors,
        }
      }),
    [pipelineSorted]
  )

  const subheadingsGroupsFromPipeline = useMemo(
    () =>
      pipelineSorted.map((s) => ({
        key: s.id,
        label: capitalizeAllFirstLetters(s.name),
      })),
    [pipelineSorted]
  )

  // View toggle configuration
  const viewToggleConfig = {
    value: viewMode,
    // "Table", not "Grouped" — it is a table, and the grouping into status sections is
    // incidental to that rather than the point of the view.
    optionOne: 'Table',
    optionTwo: 'Kanban',
    iconOne: BetweenHorizonalStart,
    iconTwo: LayoutDashboard,
    onChange: (value: number) => {
      onViewModeChange(value)
    },
    disabled: false,
    className: 'w-[230px]'
  }

  // Handle kanban drag end (full list update). Batch manual_sort persists via onItemUpdate + /api/projects/manual-sort.
  const kanbanDragEnd = (updatedData: ProjectBoardTableItem[]) => {
    onDataUpdate(updatedData)
  }

  // Handle subheadings drag end (grouped view): update local state and persist status changes via API
  const subheadingsDragEnd = (updatedData: ProjectBoardTableItem[]) => {
    if (onSubheadingsDragEnd) {
      onSubheadingsDragEnd(updatedData)
    } else {
      onDataUpdate(updatedData)
    }
  }

  // SubHeadings configuration (grouped view)
  const subheadingsColumnKey = 'project_status_id'
  const subheadingsCardKey = 'id'

  const subheadingsConfig = {
    columnKey: subheadingsColumnKey,
    groups: subheadingsGroupsFromPipeline,
    subheadingsDragEnd: subheadingsDragEnd,
    manualSorting: true,
    idKey: subheadingsCardKey,
    loadingItemIds: [...loadingProjectIds, ...kanbanManualSortIds],
    onSubheadingsItemUpdate: async (ctx: SubheadingsUpdateContext<ProjectBoardTableItem>) => {
      const { groupedData, sourceGroup, targetGroup } = ctx
      const colsToSync = getAffectedColumnKeys(sourceGroup, targetGroup)
      const rows = buildManualSortUpsertRowsFromGrouped(
        groupedData as unknown as Record<string, Record<string, unknown>[]>,
        colsToSync,
        subheadingsColumnKey,
        subheadingsCardKey
      ) as { id: string; project_status_id: string; manual_sorting: number }[]

      if (rows.length === 0) return

      const ids = rows.map((r) => r.id)
      setKanbanManualSortIds(ids)
      try {
        const ok = await projectsHook.reorderManualSort(rows)
        if (!ok) {
          console.error('Subheadings manual sort failed:', projectsHook.error)
          return
        }
        const refreshed = await projectsHook.getAll({ limit: 500 })
        if (refreshed?.data) {
          onDataUpdate(mapApiProjectsToBoardItems(refreshed.data))
        }
      } finally {
        setKanbanManualSortIds([])
      }
    },
  }

  // Handle kanban card actions
  const handleKanbanCardActions = (action: string, projectData: ProjectBoardTableItem) => {
    console.log(`🎴 Kanban: Card action - ${action}`, projectData)

    // Handle different actions
    switch (action) {
      case 'edit':
        console.log('Edit project:', projectData)
        break
      case 'delete':
        console.log('Delete project:', projectData)
        break
      case 'click':
        handleRowClick(projectData)
        break
      default:
        console.log('Unknown action:', action)
    }
  }

  const kanbanColumnKey = 'project_status_id'
  const kanbanCardKey = 'id'

  // Kanban configuration
  const kanbanConfig = {
    columnKey: kanbanColumnKey,
    cardKey: kanbanCardKey,
    cardTitle: "Project",
    cardContent: "address",
    dateKey: "created_at",
    minCards: 4,
    hideEmptyColumns: false,
    manualSorting: true,
    cardTemplate: KanbanProjectCard,
    sortableColumns: ["address", "status", "after_repair_value", "mortgage_amount", "investor_capital"],
    columns: kanbanColumnsFromPipeline,
    kanbanDragEnd: kanbanDragEnd,
    loadingItemIds: [...loadingProjectIds, ...kanbanManualSortIds],
    handleCardActions: handleKanbanCardActions,
    onAddItem: !canCreateProject ? undefined : async (tempItem: any) => {
      setTimeout(async () => {
        try {
          const companyId = tempItem.company_id ?? tempItem.project?.company_id ?? null
          if (!companyId) {
            console.warn('Skipping create: company_id is required for new project')
            return
          }

          const columnStatusIdRaw = tempItem[kanbanConfig.columnKey]
          const projectStatusId =
            columnStatusIdRaw != null && String(columnStatusIdRaw).trim()
              ? String(columnStatusIdRaw).trim()
              : undefined

          // Create minimal project; API assigns manual_sorting = max in column + 1
          const created = await projectsHook.create({
            company_id: String(companyId),
            address: tempItem.address ?? 'New project',
            project_status_id: projectStatusId,
          })
          if (!created) return

          // Optional: refresh list so the real UUID replaces the temp id
          const refreshed = await projectsHook.getAll({ limit: 500 })
          if (refreshed?.data) {
            onDataUpdate(mapApiProjectsToBoardItems(refreshed.data))
          }
        } catch (e) {
          console.error('Create new project failed:', e)
        }
      }, 0)
    },
    onItemUpdate: async (
      _item: ProjectBoardTableItem,
      _newColumnKey: string,
      _newRowIndex: number,
      kanbanUpdateContext: KanbanUpdateContext<ProjectBoardTableItem>
    ) => {
      const { groupedData, sourceColumn, targetColumn } = kanbanUpdateContext
      const colsToSync = getAffectedColumnKeys(sourceColumn, targetColumn)
      const rows = buildManualSortUpsertRowsFromGrouped(
        groupedData as unknown as Record<string, Record<string, unknown>[]>,
        colsToSync,
        kanbanColumnKey,
        kanbanCardKey
      ) as { id: string; project_status_id: string; manual_sorting: number }[]

      if (rows.length === 0) return

      const ids = rows.map((r) => r.id)
      setKanbanManualSortIds(ids)
      try {
        const ok = await projectsHook.reorderManualSort(rows)
        if (!ok) {
          console.error('Kanban manual sort failed:', projectsHook.error)
          return
        }
        const refreshed = await projectsHook.getAll({ limit: 500 })
        if (refreshed?.data) {
          onDataUpdate(mapApiProjectsToBoardItems(refreshed.data))
        }
      } finally {
        setKanbanManualSortIds([])
      }
    },
  }

  return (
    <div className='w-full flex flex-col gap-4 h-full p-2 lg:p-0'>
      <ScoreCards scoreCardsConfig={scoreData} />

      <div className='flex-1 min-w-0 md:overflow-auto'>
        <FilteringWrapper
          key={pathname}
          data={data}
          columns={tableColumns}
          onRowClick={handleRowClick}
          filterConfig={filterConfig}
          tableConfig={{
            ...tableConfig,
            loading: loading,
          }}
          viewToggleConfig={viewToggleConfig}
          kanbanConfig={kanbanConfig}
          subheadingsConfig={subheadingsConfig}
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

export default ProjectBoardContent
