'use client'

import PageHeader from '@/components/layout/page-header'
import React, { useEffect, useState, useRef, useCallback } from 'react'
import InvestorsContent from './investors-content'
import ActionButtons from './components/action-buttons'
import { ScoreData } from './types';
import RightSlider from '@/components/design/right-slider'
import { InvestorTableItem, filterConfig as investorsFilterConfig } from './config/table-config'
import type { FilterUniqueValuesMap } from '@/features/filtering-wrapper-multi-display/types'
import { convertFilterToApiParams, getStringFilterParam, getNumberFilterParams, getDateFilterParams, leadingIsoDateFromApi } from '@/lib/utils'
import InvestorSliderDetailsContainer from './components/investor-slider-details-container'
import InvestorSliderEditContainer from './components/investor-slider-edit-container'
import InvestorSliderAddContainer from './components/investor-slider-add-container'
import AllocationEditSlider from './components/allocation-edit-slider'
import AllocationReallocateSlider from './components/allocation-reallocate-slider'
import { Edit, Minimize2, Trash2 } from 'lucide-react'
import ConfirmModal from '@/components/confirm-modal'
import { InvestorJourneyRow } from './components/details-slider/investor-journey-row'
import { useOrgs, useAllocations, type InvestorOrgsSummary } from '@/hooks'
import type { Allocation } from '@/lib/types'
import { formatCurrency, formatDateOnly } from '@/utils/formatters'
import { useSearchParams, useRouter, usePathname } from 'next/navigation'

import type { InvestorJourneyItem } from './types'
import type { InvestorSliderExtendedLayout, InvestorSliderExtendedPanelId } from './types/investor-slider-extended-layout'
import InvestorAllocationsExtended from './components/details-slider/investor-allocations-extended'
import InstructionsModalListings from '@/components/design/InstructionsModalListings'
import { usePermissions } from '@/hooks/usePermissions'
import { ModuleKey } from '@/lib/constants'
import {
  ITEMS_PER_PAGE_OPTIONS,
  usePersistedItemsPerPage,
} from '@/features/filtering-wrapper-multi-display/hooks/use-persisted-items-per-page'

function buildInvestorJourney(
  selectedOrg: { created_at?: string; members?: Array<{ user?: { created_at?: string } }> } | null,
  allocations: Allocation[],
): InvestorJourneyItem[] {
  type JourneyRow = InvestorJourneyItem & { sortKey: string }
  const rows: JourneyRow[] = []

  /**
   * Calendar day of a journey entry, as `YYYY-MM-DD`.
   *
   * The sources are mixed — `investment_date` and `transfer_date` are DATE columns,
   * `created_at` is a timestamp — so every entry is reduced to its UTC calendar day. That
   * keeps the timeline identical for every viewer, and keeps the displayed date in step
   * with `sortKey`, which has always been the UTC day. Reading the timestamps locally
   * instead would let a row sort under one date and render under another.
   */
  const toYmd = (s: string | null | undefined) => leadingIsoDateFromApi(s)

  const adminCreatedAt = selectedOrg?.members?.[0]?.user?.created_at ?? selectedOrg?.created_at
  if (adminCreatedAt) {
    rows.push({
      title: 'Account Created',
      description: 'Investor account was created and profile completed.',
      date: formatDateOnly(adminCreatedAt, '') || toYmd(adminCreatedAt),
      sortKey: toYmd(adminCreatedAt),
      color: 'blue',
    })
  }

  allocations.forEach((a) => {
    const projectLabel = a.project?.address ?? 'project'
    const investmentDate = a.investment_date ?? a.created_at

    rows.push({
      title: 'Investment',
      description: `Investment of ${formatCurrency(a.allocation_amount)} in ${projectLabel}.`,
      date: formatDateOnly(investmentDate, '') || toYmd(investmentDate),
      sortKey: toYmd(investmentDate),
      color: 'green',
    })

    // Monthly accrual & auto distribution events from computed months
    for (const m of a.months ?? []) {
      if (m.accrual > 0) {
        rows.push({
          title: 'Interest Accrued',
          description: `${formatCurrency(m.accrual)} accrued for ${m.label} on ${projectLabel}.`,
          date: formatDateOnly(m.periodEnd, '') || m.periodEnd,
          sortKey: m.periodEnd,
          color: 'blue',
        })
      }

      if (!m.isCurrent && m.virtualAutoPayment > 0) {
        const nextYear = m.month === 12 ? m.year + 1 : m.year
        const nextMonth = m.month === 12 ? 1 : m.month + 1
        const autoDate = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`
        rows.push({
          title: 'Automatic Distribution',
          description: `Automatic distribution of ${formatCurrency(m.virtualAutoPayment)} from ${projectLabel}.`,
          date: formatDateOnly(autoDate, '') || autoDate,
          sortKey: autoDate,
          color: 'green',
        })
      }
    }

    // Manual transaction events from the embedded transactions
    for (const t of a.transactions ?? []) {
      if (t.type === 'automatic') continue
      const txDate = t.transfer_date ?? t.from_date ?? t.created_at
      if (!txDate || !t.amount) continue
      rows.push({
        title: 'Manual Distribution',
        description: `Manual distribution of ${formatCurrency(t.amount)} for ${projectLabel}.`,
        date: formatDateOnly(txDate, '') || toYmd(txDate),
        sortKey: toYmd(txDate),
        color: 'green',
      })
    }
  })

  rows.sort((a, b) => a.sortKey.localeCompare(b.sortKey))
  return rows.map(({ sortKey, ...rest }) => rest)
}

/**
 * One table row per investor org.
 *
 * Two names are in play and they are not interchangeable: `org.name` is the investing
 * entity ("Ellis Holdings LLC"), while `representativeUser.name` is that entity's
 * contact person ("Jordan Ellis"). A single person is frequently the contact on several
 * entities, so the contact name repeats down the table — `entityName` is what actually
 * distinguishes those rows from each other.
 */
function mapOrgsToInvestorTableItems(orgs: any[]): InvestorTableItem[] {
  return orgs.map((org: any) => {
    const adminUsers = (org.members || []).map((member: any) => member.user).filter(Boolean)
    const representativeUser = adminUsers[0] || {
      id: '',
      email: null,
      name: org.name,
      created_at: org.created_at,
      updated_at: org.updated_at,
    }
    return {
      ...representativeUser,
      org_id: org.id,
      name: {
        label: representativeUser.name || org.name || 'N/A',
        bg: org.color_bg ?? null,
        fg: org.color_text ?? null,
      } as any,
      entityName: org.name ?? null,
      noteExpirationDate: org.note_expiration_date ?? null,
      totalInvested: org.totalInvested ?? 0,
      projectsCount: org.projectsCount ?? 0,
      projectNames: Array.isArray(org.projectNames) ? org.projectNames : [],
    }
  })
}

const Index = () => {
  const { canCreate, canEdit, canDelete } = usePermissions()
  const hasCreate = canCreate(ModuleKey.INVESTORS)
  const hasEdit = canEdit(ModuleKey.INVESTORS)
  const hasDelete = canDelete(ModuleKey.INVESTORS)

  const orgsHook = useOrgs()
  const allocationsHook = useAllocations()

  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [selectedInvestor, setSelectedInvestor] = useState<InvestorTableItem | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isCreateMode, setIsCreateMode] = useState(false);
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [extendedPanel, setExtendedPanel] = useState<InvestorSliderExtendedPanelId | null>(null)

  const extendedLayout = React.useMemo<InvestorSliderExtendedLayout>(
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
  const [isExporting, setIsExporting] = useState(false);
  const [showExportCSVModal, setShowExportCSVModal] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [data, setData] = useState<InvestorTableItem[]>([]);
  const [investorOrgs, setInvestorOrgs] = useState<any[]>([]);
  const [selectedOrg, setSelectedOrg] = useState<any | null>(null);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [allocationsLoading, setAllocationsLoading] = useState(false);
  const [selectedAllocation, setSelectedAllocation] = useState<Allocation | null>(null);
  const [isAllocationEditOpen, setIsAllocationEditOpen] = useState(false);
  const [isReallocateOpen, setIsReallocateOpen] = useState(false);
  const [capitalizeTarget, setCapitalizeTarget] = useState<Allocation | null>(null);
  const [capitalizeLoading, setCapitalizeLoading] = useState(false);
  const [capitalizeError, setCapitalizeError] = useState<string | null>(null);

  const [filters, setFilters] = useState<Record<string, unknown>>({});
  const [sort, setSort] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [filterUniqueValues, setFilterUniqueValues] = useState<FilterUniqueValuesMap>({});
  const [summary, setSummary] = useState<InvestorOrgsSummary | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const { itemsPerPage, onItemsPerPageChange: persistItemsPerPage } = usePersistedItemsPerPage({
    options: ITEMS_PER_PAGE_OPTIONS,
  });

  const handleItemsPerPageChange = useCallback(
    (size: number) => {
      persistItemsPerPage(size);
      setPage(1);
      loadInvestorsRef.current({ page: 1, limit: size });
    },
    [persistItemsPerPage],
  );

  const globalSearchServerSide = investorsFilterConfig.globalSearchServerSide ?? false;
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadInvestorsRef = useRef<(filterParams?: Record<string, unknown>) => Promise<void>>(null!);
  const deepLinkFetchDoneRef = useRef<string | null>(null);
  const SEARCH_DEBOUNCE_MS = 300;

  const loadInvestors = async (filterParams?: Record<string, unknown>) => {
    setIsLoading(true);
    setError(null);

    const currentFilters = (filterParams?.filters as Record<string, unknown> | undefined) ?? filters;
    const limit =
      filterParams && typeof (filterParams as { limit?: number }).limit === 'number'
        ? (filterParams as { limit: number }).limit
        : itemsPerPage;

    const params: Record<string, unknown> = {
      limit,
      page: filterParams?.page ?? page,
      sort: filterParams?.sort ?? sort ?? undefined,
      ...currentFilters,
    };
    if (filterParams?.search !== undefined) params.search = filterParams.search || undefined;
    else if (globalSearchServerSide && searchTerm.trim()) params.search = searchTerm.trim();
    if (params.filters) delete params.filters;

    try {
      const response = await orgsHook.getAllInvestorsWithFacets(params as any);
      if (response) {
        setInvestorOrgs(response.data as any[]);
        setData(mapOrgsToInvestorTableItems(response.data as any[]));
        setFilterUniqueValues((response.uniqueValues as FilterUniqueValuesMap) ?? {});
        setSummary(response.summary ?? null);
        if (typeof response.total === 'number') setTotal(response.total);
        if (filterParams?.page != null) setPage(filterParams.page as number);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load investors');
      console.error('Error loading investors:', err);
    } finally {
      setIsLoading(false);
    }
  };
  loadInvestorsRef.current = loadInvestors;

  useEffect(() => {
    loadInvestors();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial load; refetch via loadInvestorsRef
  }, []);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  const handleServerSearchChange = useCallback(
    (term: string) => {
      setSearchTerm(term);
      if (!globalSearchServerSide) return;
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = setTimeout(() => {
        loadInvestorsRef.current({ search: term || undefined, page: 1 });
        searchDebounceRef.current = null;
      }, SEARCH_DEBOUNCE_MS);
    },
    [globalSearchServerSide],
  );

  const handleSortChange = (sortSpec: string | undefined) => {
    setSort(sortSpec ?? undefined);
    setPage(1);
    loadInvestors({ sort: sortSpec ?? undefined, page: 1 });
  };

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
        valueField?: 'id' | 'item';
      };
    },
  ) => {
    const apiParams = convertFilterToApiParams(key, items, type, columnConfig);
    const newFilters = { ...filters };

    const customTextParam = columnConfig?.filterApiParams?.text;
    const customNumberParams = columnConfig?.filterApiParams?.number;
    const customDateParams = columnConfig?.filterApiParams?.date;

    const paramNames = [
      customTextParam || getStringFilterParam(key),
      customNumberParams?.from || getNumberFilterParams(key)?.from,
      customNumberParams?.to || getNumberFilterParams(key)?.to,
      customDateParams?.start || getDateFilterParams(key)?.start,
      customDateParams?.end || getDateFilterParams(key)?.end,
    ].filter(Boolean) as string[];

    paramNames.forEach((paramName) => {
      if (paramName && newFilters[paramName] !== undefined) {
        delete newFilters[paramName];
      }
    });

    Object.keys(apiParams).forEach((paramKey) => {
      const value = apiParams[paramKey];
      if (
        value !== null &&
        value !== undefined &&
        value !== '' &&
        !(Array.isArray(value) && value.length === 0)
      ) {
        newFilters[paramKey] = value;
      }
    });

    setFilters(newFilters);
    setPage(1);
    loadInvestors({ filters: newFilters, page: 1 });
  };

  const investorJourneyData = React.useMemo(
    () => buildInvestorJourney(selectedOrg, allocations),
    [selectedOrg, allocations]
  )

  const scoreData: ScoreData[] = [
    {
      title: 'Total Investors',
      description: 'Total number of investors matching current filters',
      value: summary?.investor_count ?? 0,
      prefix: null,
    },
    {
      title: 'Total Invested',
      description: 'Lifetime commitment across the filtered investor set, closed deals included',
      value: summary?.total_invested_sum ?? 0,
      prefix: '$',
      // Second figure so the lifetime number and the currently-deployed number are visible
      // together; the latter is what the project board and dashboard report.
      secondaryLabel: 'Active',
      secondaryValue: summary?.total_invested_active_sum ?? 0,
    },
    {
      title: 'Total Projects',
      description: 'Sum of project counts for filtered investors (projects may be counted more than once)',
      value: summary?.total_projects_count_sum ?? 0,
      prefix: null,
    },
  ]

  /** Opens the confirmation step. The download itself happens in {@link runExportCsv}. */
  const handleExportCSV = () => {
    setExportError(null)
    setShowExportCSVModal(true)
  }

  /**
   * Download the investor list as CSV, matching what is currently on screen — the same
   * filters, search and sort are sent to the export endpoint. Previously this only opened
   * an instructions modal and never produced a file.
   */
  const runExportCsv = async () => {
    setIsExporting(true)
    setExportError(null)
    try {
      const params: Record<string, unknown> = {
        sort: sort ?? undefined,
        ...filters,
      }
      if (globalSearchServerSide && searchTerm.trim()) params.search = searchTerm.trim()

      const result = await orgsHook.exportInvestorsAsCsv(params as any)
      if (!result.ok || !result.blob) {
        setExportError(result.error ?? 'Export failed')
        return
      }
      const url = URL.createObjectURL(result.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'investors.csv'
      link.click()
      URL.revokeObjectURL(url)
      setShowExportCSVModal(false)
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setIsExporting(false)
    }
  }

  const handleAddInvestor = () => {
    setSelectedInvestor(null)
    setIsEditMode(false)
    setIsCreateMode(true)
    setExtendedPanel(null)
    setIsPanelOpen(true)
  }

  const handleRowClick = (investor: InvestorTableItem, orgRecord?: any) => {
    setExtendedPanel(null)
    setSelectedInvestor(investor)
    setIsCreateMode(false)
    const org =
      orgRecord ??
      (investor.org_id ? investorOrgs.find((o: any) => o.id === investor.org_id) ?? null : null)
    setSelectedOrg(org)
    setAllocations([])
    setIsPanelOpen(true)
  }

  // Deep-link: ?investor=<org_id> opens slider even when that row is not on the current page
  useEffect(() => {
    const investorOrgId = searchParams.get('investor')
    if (!investorOrgId || isPanelOpen) return

    const clearInvestorParam = () => {
      const params = new URLSearchParams(searchParams.toString())
      params.delete('investor')
      const qs = params.toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    }

    const fromTable = data.find((d) => d.org_id === investorOrgId)
    if (fromTable) {
      deepLinkFetchDoneRef.current = null
      handleRowClick(fromTable)
      clearInvestorParam()
      return
    }

    if (isLoading) return
    if (deepLinkFetchDoneRef.current === investorOrgId) return
    deepLinkFetchDoneRef.current = investorOrgId

    let cancelled = false
    orgsHook
      .getAllInvestorsWithFacets({ org_ids: [investorOrgId], limit: 1, page: 1 })
      .then((res) => {
        if (cancelled || !res?.data?.length) return
        const raw = res.data[0] as any
        const row = mapOrgsToInvestorTableItems([raw])[0]
        if (!row) return
        handleRowClick(row, raw)
        clearInvestorParam()
      })
    return () => {
      cancelled = true
    }
  }, [data, searchParams, isLoading, isPanelOpen, pathname, router])

  useEffect(() => {
    if (!searchParams.get('investor')) deepLinkFetchDoneRef.current = null
  }, [searchParams])

  useEffect(() => {
    if (!selectedOrg?.id) return
    setAllocationsLoading(true)
    allocationsHook.getAll({ investorOrgIds: [selectedOrg.id], limit: 1000 })
      .then((res) => setAllocations(res?.data ?? []))
      .finally(() => setAllocationsLoading(false))
  }, [selectedOrg?.id])

  const handleAllocationClick = (allocation: Allocation) => {
    setSelectedAllocation(allocation)
    setIsAllocationEditOpen(true)
  }

  /** Reloads the open investor's allocations after a write. */
  const refreshAllocations = () => {
    if (!selectedOrg?.id) return
    allocationsHook.getAll({ investorOrgIds: [selectedOrg.id], limit: 1000 }).then((res) => {
      setAllocations(res?.data ?? [])
    })
  }

  const handleReallocateClick = (allocation: Allocation) => {
    setSelectedAllocation(allocation)
    setIsReallocateOpen(true)
  }

  /**
   * Capitalizes a compounding note whose anniversary has passed: settles the position and
   * reopens it in the same project at the grown principal. Confirmed first because it is a
   * money movement that writes an audit row and cannot be undone from the UI.
   */
  const handleCapitalizeConfirm = async () => {
    if (!capitalizeTarget) return
    setCapitalizeLoading(true)
    setCapitalizeError(null)
    try {
      const res = await fetch(`/api/allocations/${capitalizeTarget.id}/rebase`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Failed to capitalize interest')
      setCapitalizeTarget(null)
      refreshAllocations()
      reloadInvestors()
    } catch (e) {
      setCapitalizeError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setCapitalizeLoading(false)
    }
  }

  /**
   * Hand-off from the edit drawer. `selectedAllocation` is already the right row, so this
   * only swaps which panel is showing — closing the edit drawer must not clear the
   * selection the reallocation panel is about to read.
   */
  const handleReallocateFromEditDrawer = () => {
    setIsAllocationEditOpen(false)
    setIsReallocateOpen(true)
  }

  const reloadInvestors = async () => {
    await loadInvestorsRef.current({ page: 1 });
  }

  const handleDeleteConfirm = async () => {
    if (!selectedOrg?.id) return
    setDeleteLoading(true)
    setDeleteError(null)
    const result = await orgsHook.delete(selectedOrg.id)
    if (result.success) {
      setDeleteConfirmOpen(false)
      setIsPanelOpen(false)
      setExtendedPanel(null)
      setSelectedInvestor(null)
      setSelectedOrg(null)
      setIsDeleteMode(false)
      await reloadInvestors()
    } else {
      if (result.relatedProjects && result.relatedProjects.length > 0) {
        setDeleteError(
          `Cannot delete: this investor has ${result.relatedProjects.length} related project(s). Remove allocations first.`
        )
      } else {
        setDeleteError(result.error ?? 'Failed to delete investor.')
      }
    }
    setDeleteLoading(false)
  }

  return (
    <div className='flex-1 flex flex-col h-full w-full min-w-0 overflow-hidden relative'>
         {/* Header */}
         <header className='absolute top-0 left-0 w-full lg:w-[calc(100%)] flex flex-col md:flex-row gap-4 p-4 border-b border-tertiary/10 md:items-center items-start justify-between flex-shrink-0
         bg-background/20 backdrop-blur-sm z-[50]'>
            <PageHeader />
            <ActionButtons onExportCSV={handleExportCSV} onAddInvestor={hasCreate ? handleAddInvestor : undefined} isExporting={isExporting} />
        </header>

        
        <div className='flex-1 overflow-y-auto flex pb-2 min-w-0 pt-[140px] lg:pt-[100px] w-full'>
        {/* Main content */}
            <div className='h-full w-full pr-2 pt-2 min-w-0'>
              <InvestorsContent 
              data={data} 
              scoreData={scoreData} 
              loading={isLoading} 
              handleRowClick={handleRowClick}
              onFilterApply={handleFilterApply}
              onSortChange={handleSortChange}
              filterConfig={{
                ...investorsFilterConfig,
                itemsPerPage,
                onItemsPerPageChange: handleItemsPerPageChange,
              }}
              serverPagination={{
                total,
                page,
                limit: itemsPerPage,
                onPageChange: (p) => {
                  setPage(p);
                  loadInvestors({ page: p });
                },
              }}
              filterUniqueValues={filterUniqueValues}
              serverSearchTerm={globalSearchServerSide ? searchTerm : undefined}
              onServerSearchChange={globalSearchServerSide ? handleServerSearchChange : undefined}
              serverSearchTotal={globalSearchServerSide ? total : undefined}
              />
            </div>
        </div>

        <RightSlider
        isOpen={isPanelOpen}
        onClose={() => { setIsPanelOpen(false); setExtendedPanel(null); setIsEditMode(false); setIsCreateMode(false); setIsDeleteMode(false); setSelectedOrg(null); setIsAllocationEditOpen(false); setSelectedAllocation(null); }}
        header={isCreateMode ? "Add Investor" : isEditMode ? "Edit Investor" : "Investor Details"}
        subHeader={isCreateMode ? "New Investor" : selectedInvestor ? (typeof selectedInvestor.name === 'object' ? selectedInvestor.name?.label : selectedInvestor.name) || "Investor" : "Sub Header"}
        expandToFullScreen={extendedPanel !== null}
        headerActions={isCreateMode ? undefined : selectedInvestor ? [
          ...(extendedPanel !== null ? [{
            icon: Minimize2,
            onClick: () => {
              setExtendedPanel(null)
            },
            ariaLabel: 'Collapse extended view'
          }] : []),
          ...(hasEdit && !isEditMode ? [{
            icon: Edit,
            variant: 'primary' as const,
            onClick: () => {
              setIsEditMode(true)
            },
            ariaLabel: 'Edit investor',
            title: 'Edit investor'
          }] : []),
          ...(hasDelete ? [{
            icon: Trash2,
            variant: 'destructive' as const,
            onClick: () => {
              setDeleteError(null)
              setDeleteConfirmOpen(true)
            },
            ariaLabel: 'Delete investor',
            title: 'Delete investor'
          }] : []),
        ] : undefined}
        >
          {isCreateMode ? (
            <InvestorSliderAddContainer
              onSuccess={() => {
                setIsPanelOpen(false)
                setIsCreateMode(false)
                reloadInvestors()
              }}
              onCancel={() => { setIsPanelOpen(false); setIsCreateMode(false) }}
            />
          ) : isEditMode ? (
            <InvestorSliderEditContainer
              selectedInvestor={selectedInvestor}
              selectedOrg={selectedOrg}
              initialAllocations={allocations}
              onSuccess={() => {
                setIsPanelOpen(false)
                setIsEditMode(false)
                reloadInvestors()
              }}
              onCancel={() => setIsEditMode(false)}
            />
          ) : (
            <div className={`w-full flex flex-row ${extendedPanel !== null ? 'h-[calc(100vh-110px)] w-full' : 'h-full'}`}>
              <div className={`${extendedPanel !== null ? 'max-w-[400px] w-full h-[calc(100vh-110px)] overflow-y-auto sticky top-0 pr-2' : 'w-full'}`}>
                <InvestorSliderDetailsContainer 
                  selectedInvestor={selectedInvestor} 
                  selectedOrg={selectedOrg}
                  allocations={allocations}
                  allocationsLoading={allocationsLoading}
                  investorJourneyData={investorJourneyData}
                  extendedLayout={extendedLayout}
                  onAllocationClick={handleAllocationClick}
                  onReallocate={hasEdit ? handleReallocateClick : undefined}
                  onCapitalize={hasEdit ? setCapitalizeTarget : undefined}
                />
              </div>
              {extendedPanel === 'journey' && investorJourneyData.length > 0 && (
                <div className="p-3 space-y-0 h-[calc(100vh-110px)] overflow-y-auto hidden lg:block w-full">
                  {investorJourneyData.map((item, index) => (
                    <InvestorJourneyRow key={index} item={item} variant="md" />
                  ))}
                </div>
              )}
              {extendedPanel === 'allocations' && (
                <div className="h-[calc(100vh-110px)] overflow-y-auto hidden lg:block w-full min-w-0">
                  <InvestorAllocationsExtended
                    allocations={allocations}
                    allocationsLoading={allocationsLoading}
                    onAllocationClick={handleAllocationClick}
                    onReallocate={hasEdit ? handleReallocateClick : undefined}
                    onCapitalize={hasEdit ? setCapitalizeTarget : undefined}
                  />
                </div>
              )}
            </div>
            
          )}
      </RightSlider>

      {/* Allocation Edit Slider - overlays on top of the main slider */}
      <RightSlider
        isOpen={isAllocationEditOpen}
        onClose={() => { setIsAllocationEditOpen(false); setSelectedAllocation(null); }}
        header="Edit Allocation"
        subHeader={selectedAllocation?.project?.address ?? 'Allocation'}
        width="w-[400px]"
      >
        {selectedAllocation && (
          <AllocationEditSlider
            allocation={selectedAllocation}
            onSuccess={() => {
              setIsAllocationEditOpen(false)
              setSelectedAllocation(null)
              if (selectedOrg?.id) {
                allocationsHook.getAll({ investorOrgIds: [selectedOrg.id], limit: 1000 }).then((res) => {
                  setAllocations(res?.data ?? [])
                })
              }
            }}
            onCancel={() => { setIsAllocationEditOpen(false); setSelectedAllocation(null); }}
            onReallocate={hasEdit ? handleReallocateFromEditDrawer : undefined}
          />
        )}
      </RightSlider>

      {/* Reallocation - moves this position without closing the source project */}
      <RightSlider
        isOpen={isReallocateOpen}
        onClose={() => { setIsReallocateOpen(false); setSelectedAllocation(null); }}
        header="Reallocate Position"
        subHeader={selectedAllocation?.project?.address ?? 'Allocation'}
        width="w-[460px]"
      >
        {selectedAllocation && (
          <AllocationReallocateSlider
            allocation={selectedAllocation}
            onClose={() => { setIsReallocateOpen(false); setSelectedAllocation(null); }}
            onSuccess={() => {
              setIsReallocateOpen(false)
              setSelectedAllocation(null)
              refreshAllocations()
              reloadInvestors()
            }}
          />
        )}
      </RightSlider>

      {/* Capitalize (re-base) confirmation */}
      <ConfirmModal
        open={capitalizeTarget != null}
        onClose={() => { setCapitalizeTarget(null); setCapitalizeError(null); }}
        title="Capitalize accrued interest"
        description={
          <>
            <p>
              This note has passed its anniversary. Capitalizing settles the current position
              in <strong>{capitalizeTarget?.project?.address ?? 'this project'}</strong> and
              reopens it at the grown principal, so future interest accrues on the larger
              balance.
            </p>
            <p className="mt-2 text-foreground/60">
              This mirrors how the legacy portfolio re-bases a compounded position. It is
              recorded in the audit trail.
            </p>
            {capitalizeError && <p className="mt-2 text-destructive">{capitalizeError}</p>}
          </>
        }
        confirmLabel="Capitalize"
        loading={capitalizeLoading}
        onConfirm={handleCapitalizeConfirm}
      />

      {/* Delete Investor Confirmation */}
      <ConfirmModal
        open={deleteConfirmOpen}
        onClose={() => { setDeleteConfirmOpen(false); setDeleteError(null); }}
        title="Delete investor"
        description={
          <>
            {selectedInvestor && (
              <p>
                Are you sure you want to delete <strong>{typeof selectedInvestor.name === 'object' ? selectedInvestor.name?.label : selectedInvestor.name}</strong>? This cannot be undone.
              </p>
            )}
            {deleteError && (
              <p className="mt-2 text-destructive">{deleteError}</p>
            )}
          </>
        }
        confirmLabel="Delete"
        variant="destructive"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
      />

      <ConfirmModal
        open={showExportCSVModal}
        onClose={() => {
          if (!isExporting) {
            setShowExportCSVModal(false)
            setExportError(null)
          }
        }}
        title="Export investors to CSV"
        description={
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              Download all rows that match your current search, column filters, and sort order
              (same rules as the table, not limited to this page).
            </p>
            <p className="text-foreground/80">
              Columns include entity name, contact name, contact email, total invested, note
              expiration, and the projects each investor holds.
            </p>
            {exportError ? <p className="text-destructive">{exportError}</p> : null}
          </div>
        }
        confirmLabel="Download CSV"
        cancelLabel="Cancel"
        onConfirm={runExportCsv}
        loading={isExporting}
      />
    </div>
  )
}

export default Index
