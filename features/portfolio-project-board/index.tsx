'use client'

import PageHeader from '@/components/layout/page-header'
import React, { useEffect, useState, useRef, useCallback } from 'react'
import ProjectBoardContent from './projectboard-content'
import ActionButtons from './components/action-buttons'
import { Project } from '@/lib/types';
import { ScoreData } from './types';
import RightSlider from '@/components/design/right-slider'
import { ProjectBoardTableItem } from './config/table-config'
import { useViewMode } from '@/hooks/useViewMode'
import { useProjects, useAllocations, useProjectStatuses, type ProjectsSummary } from '@/hooks'
import type { ProjectStatus } from '@/lib/types'
import type { Allocation } from '@/lib/types'
import { useRouter } from 'next/navigation'
import { FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'
import { convertFilterToApiParams, getStringFilterParam, getNumberFilterParams, getDateFilterParams } from '@/lib/utils'
import { filterConfig as projectFilterConfig } from './config/table-config'
import { mapApiProjectToBoardItem, mapApiProjectsToBoardItems } from './utils/map-api-project-to-board-item'
import ProjectSliderDetailsContainer from './components/project-slider-details-container'
import ProjectAllocationsExtended from './components/details-slider/project-allocations-extended'
import type { ProjectSliderExtendedLayout, ProjectSliderExtendedPanelId } from './types/project-slider-extended-layout'
import ProjectSliderEditContainer from './components/project-slider-edit-container'
import ProjectSliderAddContainer from './components/project-slider-add-container'
import { Edit, Trash2, FolderSymlink, Minimize2 } from 'lucide-react'
import DistributionViewWrapper from './components/distribution-view/distribution-view-wrapper'
import ConfirmModal from '@/components/confirm-modal'
import { usePermissions } from '@/hooks/usePermissions'
import { ModuleKey } from '@/lib/constants'

const Index = () => {
  const { canCreate, canEdit, canDelete } = usePermissions()
  const hasCreate = canCreate(ModuleKey.PROJECT_BOARD)
  const hasEdit = canEdit(ModuleKey.PROJECT_BOARD)
  const hasDelete = canDelete(ModuleKey.PROJECT_BOARD)

  const projectsHook = useProjects()
  const allocationsHook = useAllocations()
  const projectStatusesHook = useProjectStatuses()
  const router = useRouter()
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<ProjectBoardTableItem | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isCreateMode, setIsCreateMode] = useState(false);
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [distributionViewIsOpen, setDistributionViewIsOpen] = useState(false);
  const [extendedPanel, setExtendedPanel] = useState<ProjectSliderExtendedPanelId | null>(null)
  const [projectAllocations, setProjectAllocations] = useState<Allocation[]>([])
  const [projectAllocationsLoading, setProjectAllocationsLoading] = useState(false)
  const [projectAllocationsError, setProjectAllocationsError] = useState<string | null>(null)

  const extendedLayout = React.useMemo<ProjectSliderExtendedLayout>(
    () => ({
      active: extendedPanel,
      setActive: setExtendedPanel,
      toggle: (id) => {
        setExtendedPanel((prev) => (prev === id ? null : id))
      },
    }),
    [extendedPanel]
  )

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showExportCSVModal, setShowExportCSVModal] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmError, setDeleteConfirmError] = useState<string | null>(null);
  const [updatingProjectIds, setUpdatingProjectIds] = useState<string[]>([]);

  // Use reusable hook for view mode with URL synchronization
  // Defaults to 'table' and 'kanban', so we can use it without options
  const { viewMode, handleViewModeChange } = useViewMode()

  const [data, setData] = useState<ProjectBoardTableItem[]>([]);
  const [filters, setFilters] = useState<Record<string, any>>({});
  const [sort, setSort] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [filterUniqueValues, setFilterUniqueValues] = useState<FilterUniqueValuesMap>({});
  const [summary, setSummary] = useState<ProjectsSummary | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusPipeline, setStatusPipeline] = useState<ProjectStatus[]>([]);
  const [statusesLoading, setStatusesLoading] = useState(true);

  const itemsPerPage = projectFilterConfig?.itemsPerPage ?? 10;
  const globalSearchServerSide = projectFilterConfig?.globalSearchServerSide ?? false;
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadProjectsRef = useRef<(filterParams?: Record<string, any>) => Promise<void>>(null!);
  const SEARCH_DEBOUNCE_MS = 300;

  const loadProjects = async (filterParams?: Record<string, any>) => {
    if (!filterParams?.silent) setIsLoading(true)
    setError(null)
    
    const currentFilters = filterParams?.filters ?? filters;
    const params: Record<string, any> = {
      limit: itemsPerPage,
      page: filterParams?.page ?? page,
      sort: filterParams?.sort ?? (sort || undefined),
      ...currentFilters,
    };
    if (filterParams?.search !== undefined) params.search = filterParams.search || undefined;
    else if (globalSearchServerSide && searchTerm.trim()) params.search = searchTerm.trim();
    if (params.filters) delete params.filters;
    
    try {
      const response = await projectsHook.getAllWithFacets(params)
      if (response) {
        setData(mapApiProjectsToBoardItems(response.data))
        if (response.uniqueValues) setFilterUniqueValues(response.uniqueValues)
        if (response.summary) setSummary(response.summary)
        if (typeof response.total === 'number') setTotal(response.total)
        if (filterParams?.page != null) setPage(filterParams.page)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects')
      console.error('Error loading projects:', err)
    } finally {
      setIsLoading(false)
    }
  }
  loadProjectsRef.current = loadProjects;

  useEffect(() => {
    loadProjects()
  }, [])

  useEffect(() => {
    let cancelled = false
    setStatusesLoading(true)
    projectStatusesHook
      .getAll({ limit: 200 })
      .then((res) => {
        if (cancelled) return
        const rows = res?.data ?? []
        setStatusPipeline([...rows].sort((a, b) => a.sort_order - b.sort_order))
      })
      .finally(() => {
        if (!cancelled) setStatusesLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount
  }, [])

  useEffect(() => {
    if (!selectedProject?.id) {
      setProjectAllocations([])
      setProjectAllocationsError(null)
      setProjectAllocationsLoading(false)
      return
    }
    let cancelled = false
    setProjectAllocationsLoading(true)
    setProjectAllocationsError(null)
    allocationsHook
      .getAll({ projectIds: [selectedProject.id], limit: 100 })
      .then((res) => {
        if (cancelled) return
        if (res?.data) {
          setProjectAllocations(res.data)
          setProjectAllocationsError(null)
        } else {
          setProjectAllocations([])
          setProjectAllocationsError('Failed to load allocations')
        }
      })
      .finally(() => {
        if (!cancelled) setProjectAllocationsLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch when selected project changes
  }, [selectedProject?.id])

  const handleServerSearchChange = useCallback((term: string) => {
    setSearchTerm(term);
    if (!globalSearchServerSide) return;
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      loadProjectsRef.current({ search: term || undefined, page: 1 });
      searchDebounceRef.current = null;
    }, SEARCH_DEBOUNCE_MS);
  }, [globalSearchServerSide]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  // All three totals describe the current position. Which statuses count is configured per
  // status via "Include in ARV" in Configuration → Project Status.
  const scoreData: ScoreData[] = [
    {
      title: 'Total ARV',
      description: 'Total After Repair Value across statuses included in ARV',
      value: summary?.total_arv ?? 0,
      prefix: '$',
    },
    {
      title: 'Total Equity',
      description: 'Total equity across statuses included in ARV',
      value: summary?.total_equity ?? 0,
      prefix: '$',
    },
    {
      title: 'Total Investor Capital',
      description: 'Investor capital deployed in statuses included in ARV',
      value: summary?.total_investor_capital ?? 0,
      prefix: '$',
    },
  ]

  // Empty callback functions for action buttons
  /** Opens the confirmation step. The download itself happens in {@link runExportCsv}. */
  const handleExportCSV = () => {
    setExportError(null)
    setShowExportCSVModal(true)
  }

  /**
   * Download the project list as CSV, matching what is on screen — the same filters,
   * search and sort go to the export endpoint. This previously only opened an
   * instructions modal and never produced a file.
   */
  const runExportCsv = async () => {
    setExportLoading(true)
    setExportError(null)
    try {
      const params: Record<string, unknown> = {
        sort: sort ?? undefined,
        ...filters,
      }
      if (globalSearchServerSide && searchTerm.trim()) params.search = searchTerm.trim()

      const result = await projectsHook.exportProjectsAsCsv(params)
      if (!result.ok || !result.blob) {
        setExportError(result.error ?? 'Export failed')
        return
      }
      const url = URL.createObjectURL(result.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'projects.csv'
      link.click()
      URL.revokeObjectURL(url)
      setShowExportCSVModal(false)
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setExportLoading(false)
    }
  }

  const handleAddProject = () => {
    setSelectedProject(null)
    setIsEditMode(false)
    setIsCreateMode(true)
    setExtendedPanel(null)
    setIsPanelOpen(true)
  }

  const handleDataUpdate = (updatedData: ProjectBoardTableItem[]) => {
    setData(updatedData)
  }

  const mergeUpdatedProjectIntoData = (
    prev: ProjectBoardTableItem[],
    projectId: string,
    updated: Awaited<ReturnType<typeof projectsHook.update>>
  ): ProjectBoardTableItem[] => {
    if (!updated) return prev
    return prev.map((p) =>
      p.id !== projectId ? p : mapApiProjectToBoardItem(updated)
    )
  }

  const handleSubheadingsDragEnd = (updatedData: ProjectBoardTableItem[]) => {
    setData(updatedData)
    const toPersist = updatedData.filter((p) => {
      const prev = data.find((d) => d.id === p.id)
      return prev && prev.project_status_id !== p.project_status_id
    })
    toPersist.forEach((p) => {
      setUpdatingProjectIds((ids) => [...ids, p.id])
      projectsHook
        .update(p.id, { project_status_id: p.project_status_id })
        .then((updated) => {
          if (updated) {
            setData((prev) => mergeUpdatedProjectIntoData(prev, p.id, updated))
          }
        })
        .finally(() => {
          setUpdatingProjectIds((ids) => ids.filter((id) => id !== p.id))
        })
    })
  }

  const handleRowClick = (project: ProjectBoardTableItem) => {
    setExtendedPanel(null)
    setSelectedProject(project)
    setIsEditMode(false)
    setIsCreateMode(false)
    setIsPanelOpen(true)
  }

  const handleProjectAllocationRowClick = (allocation: Allocation) => {
    const orgId = allocation.investor_org_id
    if (orgId) router.push(`/portfolio-management/investors?investor=${orgId}`)
  }

  // When table header sort changes, update sort state and refetch with current filters + new sort (reset to page 1)
  const handleSortChange = (sortSpec: string | undefined) => {
    setSort(sortSpec ?? undefined)
    setPage(1)
    loadProjects({ sort: sortSpec ?? undefined, page: 1 })
  }

  const handleFilterApply = (
    key: string, 
    items: string[], 
    type: string, 
    columnConfig?: { 
      filterApiParams?: { 
        text?: string; 
        number?: { from: string; to: string }; 
        date?: { start: string; end: string }; 
        isArray?: boolean; 
        valueField?: 'id' | 'item' 
      } 
    }
  ) => {
    const apiParams = convertFilterToApiParams(key, items, type, columnConfig)
    const newFilters = { ...filters }
    
    const customTextParam = columnConfig?.filterApiParams?.text;
    const customNumberParams = columnConfig?.filterApiParams?.number;
    const customDateParams = columnConfig?.filterApiParams?.date;
    
    const paramNames = [
      customTextParam || getStringFilterParam(key),
      customNumberParams?.from || getNumberFilterParams(key)?.from,
      customNumberParams?.to || getNumberFilterParams(key)?.to,
      customDateParams?.start || getDateFilterParams(key)?.start,
      customDateParams?.end || getDateFilterParams(key)?.end,
    ].filter(Boolean) as string[]
    
    paramNames.forEach(paramName => {
      if (paramName && newFilters[paramName] !== undefined) {
        delete newFilters[paramName]
      }
    })
    
    Object.keys(apiParams).forEach(paramKey => {
      const value = apiParams[paramKey]
      if (value !== null && value !== undefined && value !== '' && 
          !(Array.isArray(value) && value.length === 0)) {
        newFilters[paramKey] = value
      }
    })
    
    setFilters(newFilters)
    setPage(1)
    loadProjects({ filters: newFilters, page: 1 })
  }

  return (
    <div className='flex-1 flex flex-col h-[100svh] max-h-[100svh] w-full min-w-0 overflow-hidden relative'>
         {/* Header */}
         <header className='absolute top-0 left-0 w-full lg:w-[calc(100%)] flex flex-col md:flex-row gap-4 p-4 border-b border-tertiary/10 items-center justify-between flex-shrink-0
         bg-background/20 backdrop-blur-sm z-[50]'>
            <PageHeader />
            <ActionButtons onExportCSV={handleExportCSV} onAddProject={hasCreate ? handleAddProject : undefined} />
        </header>

        
        <div className='flex-1 overflow-y-auto flex pb-0 min-w-0 pt-[140px] lg:pt-[100px] w-full'>
        {/* Main content */}
            <div className='h-full w-full pr-2 pt-2 min-w-0'>
              {statusesLoading || statusPipeline.length === 0 ? (
                <div className="flex items-center justify-center h-full text-sm text-foreground/60">
                  {statusesLoading ? 'Loading data...' : 'No project statuses configured. Check with support.'}
                </div>
              ) : (
              <ProjectBoardContent 
              data={data} 
              scoreData={scoreData} 
              loading={isLoading} 
              setSelectedProject={setSelectedProject} 
              setIsPanelOpen={setIsPanelOpen}
              handleRowClick={handleRowClick}
              onDataUpdate={handleDataUpdate}
              onReload={() => loadProjectsRef.current({ silent: true })}
              viewMode={viewMode}
              onViewModeChange={handleViewModeChange}
              onFilterApply={handleFilterApply}
              onSortChange={handleSortChange}
              serverPagination={{
                total,
                page,
                limit: itemsPerPage,
                onPageChange: (p) => { setPage(p); loadProjects({ page: p }); },
              }}
              filterUniqueValues={filterUniqueValues}
              onSubheadingsDragEnd={handleSubheadingsDragEnd}
              loadingProjectIds={updatingProjectIds}
              serverSearchTerm={globalSearchServerSide ? searchTerm : undefined}
              onServerSearchChange={globalSearchServerSide ? handleServerSearchChange : undefined}
              serverSearchTotal={globalSearchServerSide ? total : undefined}
              statusPipeline={statusPipeline}
              canCreateProject={hasCreate}
            />
              )}
            </div>
        </div>

        <RightSlider
        isOpen={isPanelOpen}
        width={isCreateMode ? 'md:w-[400px]' : 'lg:w-[60vw] w-screen duration-1000'}
        onClose={() => {
          setIsPanelOpen(false)
          setExtendedPanel(null)
          setIsEditMode(false)
          setIsCreateMode(false)
          setIsDeleteMode(false)
        }}
        header={isCreateMode ? 'Add a Project' : selectedProject ? 'Project Details' : 'Panel Title'}
        subHeader={isCreateMode ? 'New Project' : selectedProject ? (typeof selectedProject.address === 'object' ? selectedProject.address?.label : selectedProject.address) || undefined : undefined}
        expandToFullScreen={extendedPanel !== null}
        headerActions={isCreateMode ? undefined : selectedProject ? [
          ...(extendedPanel !== null
            ? [
                {
                  icon: Minimize2,
                  onClick: () => setExtendedPanel(null),
                  ariaLabel: 'Collapse extended view',
                },
              ]
            : []),
          ...(hasEdit && !isEditMode ? [{
            icon: Edit,
            variant: 'primary' as const,
            onClick: () => {
              setIsEditMode(true)
            },
            ariaLabel: 'Edit project',
            title: 'Edit project',
          }] : []),
          ...(hasDelete ? [{
            icon: Trash2,
            variant: 'destructive' as const,
            onClick: () => {
              if (!selectedProject?.id) return
              setDeleteConfirmError(null)
              setDeleteConfirmOpen(true)
            },
            ariaLabel: 'Delete project',
            title: 'Delete project',
          }] : []),
        ] : undefined}
        >
          {isCreateMode ? (
            <ProjectSliderAddContainer
              onSuccess={() => {
                setIsPanelOpen(false)
                setIsCreateMode(false)
                loadProjects()
              }}
              onCancel={() => { setIsPanelOpen(false); setIsCreateMode(false) }}
            />
          ) : isEditMode ? (
            <ProjectSliderEditContainer 
              selectedProject={selectedProject} 
              onDistributionViewOpen={() => setDistributionViewIsOpen(true)}
              onSuccess={() => {
                setIsPanelOpen(false)
                setIsEditMode(false)
                loadProjects()
              }}
              onCancel={() => setIsEditMode(false)}
            />
          ) : (
            <div
              className={`w-full flex flex-row ${extendedPanel !== null ? 'h-[calc(100vh-110px)] w-full' : 'h-full'}`}
            >
              <div
                className={`${extendedPanel !== null ? 'max-w-[400px] w-full h-[calc(100vh-110px)] overflow-y-auto sticky top-0 pr-2' : 'w-full'}`}
              >
                <ProjectSliderDetailsContainer
                  selectedProject={selectedProject}
                  projectAllocations={projectAllocations}
                  projectAllocationsLoading={projectAllocationsLoading}
                  projectAllocationsError={projectAllocationsError}
                  extendedLayout={extendedLayout}
                  onProjectAllocationRowClick={handleProjectAllocationRowClick}
                />
              </div>
              {extendedPanel === 'allocations' && (
                <div className="h-[calc(100vh-110px)] overflow-y-auto hidden lg:block w-full min-w-0">
                  <ProjectAllocationsExtended
                    allocations={projectAllocations}
                    allocationsLoading={projectAllocationsLoading}
                    onRowClick={handleProjectAllocationRowClick}
                  />
                </div>
              )}
            </div>
          )}
      </RightSlider>

      {/* Distribution View Modal */}
      {distributionViewIsOpen && (
        <DistributionViewWrapper
          isOpen={distributionViewIsOpen}
          onClose={() => setDistributionViewIsOpen(false)}
          selectedProject={selectedProject as ProjectBoardTableItem}
        />
      )}

      {/* Delete project confirmation modal */}
      <ConfirmModal
        open={deleteConfirmOpen}
        onClose={() => {
          setDeleteConfirmOpen(false)
          setDeleteConfirmError(null)
        }}
        title={deleteConfirmError ? 'Error' : 'Delete project?'}
        description={
          deleteConfirmError ?? (
            <>
              Delete &quot;{(typeof selectedProject?.address === 'object' ? selectedProject.address?.label : selectedProject?.address) ?? selectedProject?.id}&quot;? This cannot be undone.
            </>
          )
        }
        confirmLabel={deleteConfirmError ? 'OK' : 'Delete'}
        cancelLabel="Cancel"
        variant={deleteConfirmError ? 'default' : 'destructive'}
        hideCancel={!!deleteConfirmError}
        onConfirm={async () => {
          if (deleteConfirmError) {
            setDeleteConfirmOpen(false)
            setDeleteConfirmError(null)
            return
          }
          if (!selectedProject?.id) return
          const deleted = await projectsHook.delete(selectedProject.id)
          if (deleted) {
            setDeleteConfirmOpen(false)
            setDeleteConfirmError(null)
            setIsPanelOpen(false)
            setExtendedPanel(null)
            setSelectedProject(null)
            setIsDeleteMode(false)
            loadProjects()
          } else {
            setDeleteConfirmError(projectsHook.error ?? 'Failed to delete project.')
          }
        }}
      />

      <ConfirmModal
        open={showExportCSVModal}
        onClose={() => {
          if (!exportLoading) {
            setShowExportCSVModal(false)
            setExportError(null)
          }
        }}
        title="Export projects to CSV"
        description={
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              Download all rows that match your current search, column filters, and sort order
              (same rules as the table, not limited to this page).
            </p>
            <p className="text-foreground/80">
              Columns include address, owner, lender, title company, dates, purchase price,
              rehab budget, ARV, loan amount, investor capital, equity and leverage.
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
