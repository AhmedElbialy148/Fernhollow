'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTitleCompanies } from './useTitleCompanies'
import { useOrgs } from './useOrgs'
import { useCompanies } from './useCompanies'
import { useProjectStatuses } from './useProjectStatuses'
import type { ProjectStatus } from '@/lib/types'
import { capitalizeAllFirstLetters } from '@/lib/utils'
import { projectStatusHexColors } from '@/utils/projects/project-status-utils'
import type { DropdownItem } from '@/components/design/multi-select-2/utils/types'
import type {
  ConfigurationEntityCreateMode,
  ConfigurationEntityCreatedPayload,
} from '@/features/admin-configuration/components/configuration-create-modal'

const NEW_BADGE_TTL_MS = 120_000

interface EntityPickerSlice {
  items: DropdownItem[]
  isItemNew: (item: DropdownItem) => boolean
}

export interface ProjectStatusesPickerSlice extends EntityPickerSlice {
  /** `project_status_id` for the default row, for add-project form preselect. */
  defaultId: string | null
}

function sortProjectStatuses(statuses: ProjectStatus[]): ProjectStatus[] {
  return [...statuses].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)
  )
}

function projectStatusesToDropdownItems(statuses: ProjectStatus[]): DropdownItem[] {
  return sortProjectStatuses(statuses).map((s) => {
    const key = s.name.toLowerCase().trim()
    const fallback = projectStatusHexColors[key]
    return {
      id: s.id,
      label: capitalizeAllFirstLetters(s.name),
      value: s.id,
      color_bg: s.color_bg ?? fallback?.bg ?? null,
      color_text: s.color_text ?? fallback?.text ?? null,
    }
  })
}

function computeDefaultProjectStatusId(statuses: ProjectStatus[]): string | null {
  const sorted = sortProjectStatuses(statuses)
  const def = sorted.find((s) => s.is_default) ?? sorted[0]
  return def?.id ?? null
}

export interface UseEntityPickersReturn {
  titleCompanies: EntityPickerSlice
  contractors: EntityPickerSlice
  realtors: EntityPickerSlice
  lenders: EntityPickerSlice
  companies: EntityPickerSlice
  projectStatuses: ProjectStatusesPickerSlice
  openCreateModal: (mode: ConfigurationEntityCreateMode, query: string) => void
  createModal: {
    open: boolean
    mode: ConfigurationEntityCreateMode
    initialName: string
    setOpen: (v: boolean) => void
    onSuccess: () => void
    onEntityCreated: (payload: ConfigurationEntityCreatedPayload) => void
  }
}

function toDropdownItems(
  data: { id: string; name: string; color_bg?: string | null; color_text?: string | null }[]
): DropdownItem[] {
  return data.map((r) => ({
    id: r.id,
    label: r.name,
    value: r.id,
    color_bg: r.color_bg,
    color_text: r.color_text,
  }))
}

/**
 * Page-neutral hook providing entity dropdown items + create-modal wiring.
 *
 * Call once in any form component. Each entity gets `{ items, isItemNew }`.
 * One shared create modal is returned via `openCreateModal` / `createModal`.
 *
 * To add an entity: call its API hook, add a load effect, register it in
 * `refetchByMode`, and expose it in the return object.
 */
export function useEntityPickers(): UseEntityPickersReturn {
  // ── API hooks ──────────────────────────────────────────────────────────
  const titleCompaniesHook = useTitleCompanies()
  const orgsHook = useOrgs()
  const companiesHook = useCompanies()
  const projectStatusesHook = useProjectStatuses()

  // ── Items state (one entry per entity) ─────────────────────────────────
  const [titleCompanyItems, setTitleCompanyItems] = useState<DropdownItem[]>([])
  const [contractorItems, setContractorItems] = useState<DropdownItem[]>([])
  const [realtorItems, setRealtorItems] = useState<DropdownItem[]>([])
  const [lenderItems, setLenderItems] = useState<DropdownItem[]>([])
  const [companyItems, setCompanyItems] = useState<DropdownItem[]>([])
  const [projectStatusItems, setProjectStatusItems] = useState<DropdownItem[]>([])
  const [projectStatusesDefaultId, setProjectStatusesDefaultId] = useState<string | null>(null)

  // ── "New" badge TTL map (shared across all entities) ───────────────────
  const [createdAtById, setCreatedAtById] = useState<Record<string, number>>({})

  const isItemNew = useCallback(
    (item: DropdownItem) => {
      const ts = createdAtById[item.id]
      return ts != null && Date.now() - ts < NEW_BADGE_TTL_MS
    },
    [createdAtById]
  )

  const markCreatedAt = useCallback((id: string) => {
    setCreatedAtById((prev) => ({ ...prev, [id]: Date.now() }))
  }, [])

  // ── Load on mount ──────────────────────────────────────────────────────
  useEffect(() => {
    titleCompaniesHook.getAll({ limit: 500 }).then((res) => {
      if (res?.data) setTitleCompanyItems(toDropdownItems(res.data))
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    orgsHook.getAll({ org_type: 'contractor', limit: 500 }).then((res) => {
      if (res?.data) setContractorItems(toDropdownItems(res.data))
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    orgsHook.getAll({ org_type: 'realtor', limit: 500 }).then((res) => {
      if (res?.data) setRealtorItems(toDropdownItems(res.data))
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    orgsHook.getAll({ org_type: 'lender', limit: 500 }).then((res) => {
      if (res?.data) setLenderItems(toDropdownItems(res.data))
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    companiesHook.getAll({ limit: 500 }).then((res) => {
      if (res?.data) setCompanyItems(toDropdownItems(res.data))
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    projectStatusesHook.getAll({ limit: 1000 }).then((res) => {
      if (!res?.data?.length) {
        setProjectStatusItems([])
        setProjectStatusesDefaultId(null)
        return
      }
      setProjectStatusItems(projectStatusesToDropdownItems(res.data))
      setProjectStatusesDefaultId(computeDefaultProjectStatusId(res.data))
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Refetch by mode ────────────────────────────────────────────────────
  const refetchTitleCompanies = useCallback(async () => {
    const res = await titleCompaniesHook.getAll({ limit: 500 })
    if (res?.data) setTitleCompanyItems(toDropdownItems(res.data))
  }, [titleCompaniesHook])

  const refetchContractors = useCallback(async () => {
    const res = await orgsHook.getAll({ org_type: 'contractor', limit: 500 })
    if (res?.data) setContractorItems(toDropdownItems(res.data))
  }, [orgsHook])

  const refetchRealtors = useCallback(async () => {
    const res = await orgsHook.getAll({ org_type: 'realtor', limit: 500 })
    if (res?.data) setRealtorItems(toDropdownItems(res.data))
  }, [orgsHook])

  const refetchLenders = useCallback(async () => {
    const res = await orgsHook.getAll({ org_type: 'lender', limit: 500 })
    if (res?.data) setLenderItems(toDropdownItems(res.data))
  }, [orgsHook])

  const refetchCompanies = useCallback(async () => {
    const res = await companiesHook.getAll({ limit: 500 })
    if (res?.data) setCompanyItems(toDropdownItems(res.data))
  }, [companiesHook])

  const refetchProjectStatuses = useCallback(async () => {
    const res = await projectStatusesHook.getAll({ limit: 1000 })
    if (!res?.data?.length) {
      setProjectStatusItems([])
      setProjectStatusesDefaultId(null)
      return
    }
    setProjectStatusItems(projectStatusesToDropdownItems(res.data))
    setProjectStatusesDefaultId(computeDefaultProjectStatusId(res.data))
  }, [projectStatusesHook])

  const refetchByModeRef = useRef<Partial<Record<ConfigurationEntityCreateMode, () => Promise<void> | void>>>({})
  refetchByModeRef.current = {
    titleCompanies: refetchTitleCompanies,
    contractors: refetchContractors,
    realtors: refetchRealtors,
    lenders: refetchLenders,
    companies: refetchCompanies,
    projectStatuses: refetchProjectStatuses,
  }

  // ── Modal state (single instance) ──────────────────────────────────────
  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<ConfigurationEntityCreateMode>('titleCompanies')
  const [modalInitialName, setModalInitialName] = useState('')

  const openCreateModal = useCallback((mode: ConfigurationEntityCreateMode, query: string) => {
    setModalMode(mode)
    setModalInitialName(query)
    setModalOpen(true)
  }, [])

  const onModalSuccess = useCallback(() => {
    const fn = refetchByModeRef.current[modalMode]
    if (fn) void fn()
  }, [modalMode])

  const onEntityCreated = useCallback(
    (payload: ConfigurationEntityCreatedPayload) => {
      markCreatedAt(payload.record.id)
    },
    [markCreatedAt]
  )

  // ── Return ─────────────────────────────────────────────────────────────
  return {
    titleCompanies: { items: titleCompanyItems, isItemNew },
    contractors: { items: contractorItems, isItemNew },
    realtors: { items: realtorItems, isItemNew },
    lenders: { items: lenderItems, isItemNew },
    companies: { items: companyItems, isItemNew },
    projectStatuses: {
      items: projectStatusItems,
      isItemNew,
      defaultId: projectStatusesDefaultId,
    },
    openCreateModal,
    createModal: {
      open: modalOpen,
      mode: modalMode,
      initialName: modalInitialName,
      setOpen: setModalOpen,
      onSuccess: onModalSuccess,
      onEntityCreated,
    },
  }
}
