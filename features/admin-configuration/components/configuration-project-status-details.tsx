'use client'

import React, { useEffect, useState } from 'react'
import type { ProjectStatus } from '@/lib/types'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { Check } from 'lucide-react'
import ColorField from '@/components/design/color/ColorField'
import { ConfigurationFormColorFields } from './configuration-form-color-fields'

interface ConfigurationProjectStatusDetailsProps {
  status: ProjectStatus | null
  isEditMode: boolean
  onExitEditMode: () => void
  onSave: (
    id: string,
    data: {
      name?: string
      color_bg?: string | null
      color_text?: string | null
      sort_order?: number
      is_default?: boolean
      include_in_arv?: boolean
    }
  ) => Promise<boolean>
}

export function ConfigurationProjectStatusDetails({
  status,
  isEditMode,
  onExitEditMode,
  onSave,
}: ConfigurationProjectStatusDetailsProps) {
  const [editName, setEditName] = useState(status?.name ?? '')
  const [editSortOrder, setEditSortOrder] = useState(String(status?.sort_order ?? 0))
  const [editDefault, setEditDefault] = useState(Boolean(status?.is_default))
  const [editIncludeInArv, setEditIncludeInArv] = useState(status?.include_in_arv !== false)
  const [editColorBg, setEditColorBg] = useState<string | undefined>(status?.color_bg ?? undefined)
  const [editColorText, setEditColorText] = useState<string | undefined>(status?.color_text ?? undefined)
  const [saveLoading, setSaveLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setEditName(status?.name ?? '')
    setEditSortOrder(String(status?.sort_order ?? 0))
    setEditDefault(Boolean(status?.is_default))
    setEditIncludeInArv(status?.include_in_arv !== false)
    setEditColorBg(status?.color_bg ?? undefined)
    setEditColorText(status?.color_text ?? undefined)
    setError(null)
  }, [status])

  if (!status) return null

  const handleSave = async () => {
    const name = editName.trim()
    if (!name) {
      setError('Name is required.')
      return
    }
    const sortNum = Number(editSortOrder)
    if (!Number.isFinite(sortNum)) {
      setError('Sort order must be a number.')
      return
    }
    setError(null)
    setSaveLoading(true)
    try {
      const ok = await onSave(status.id, {
        name,
        color_bg: editColorBg ?? null,
        color_text: editColorText ?? null,
        sort_order: Math.trunc(sortNum),
        is_default: editDefault,
        include_in_arv: editIncludeInArv,
      })
      if (!ok) setError('Failed to update project status.')
    } catch {
      setError('Failed to update project status.')
    } finally {
      setSaveLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm px-3 py-2">
          {error}
        </div>
      )}

      {isEditMode ? (
        <>
          <GlassInput
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            placeholder="Status name"
            label="Name"
            type="text"
            theme="dark"
            size="sm"
            labelPosition="top"
            required
          />
          <ConfigurationFormColorFields
            colorBg={editColorBg}
            colorText={editColorText}
            onColorBgChange={setEditColorBg}
            onColorTextChange={setEditColorText}
          />
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={editDefault}
              onChange={(e) => setEditDefault(e.target.checked)}
              className="rounded border-foreground/20"
            />
            Default for new projects
          </label>
          <label className="flex items-start gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={editIncludeInArv}
              onChange={(e) => setEditIncludeInArv(e.target.checked)}
              className="mt-0.5 rounded border-foreground/20"
            />
            <span>
              Include in ARV
              <span className="block text-xs text-muted-foreground">
                Counts projects in this status toward Total ARV, Total Equity and Total
                Investor Capital on the board and dashboard.
              </span>
            </span>
          </label>
          <div className="flex gap-2 justify-end">
            <PrimaryButton
              onClick={onExitEditMode}
              size="sm"
              variant="secondary"
            >
              Cancel
            </PrimaryButton>
            <PrimaryButton
              onClick={handleSave}
              disabled={saveLoading}
              size="sm"
              icon={Check}
              iconPosition="right"
              variant="primary"
            >
              {saveLoading ? 'Saving…' : 'Save'}
            </PrimaryButton>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-sm text-foreground/70">Name</p>
            <p className="text-foreground font-medium mt-0.5">{status.name}</p>
          </div>
          <div>
            <p className="text-sm text-foreground/70">Sort order</p>
            <p className="text-foreground font-medium mt-0.5">{status.sort_order}</p>
          </div>
          <div>
            <p className="text-sm text-foreground/70">Default</p>
            <p className="text-foreground font-medium mt-0.5">{status.is_default ? 'Yes' : 'No'}</p>
          </div>
          <div>
            <p className="text-sm text-foreground/70">Include in ARV</p>
            <p className="text-foreground font-medium mt-0.5">
              {status.include_in_arv !== false ? 'Yes' : 'No'}
            </p>
          </div>
          <ColorField title="Color" bg={status.color_bg} text={status.color_text} />
          <p className="text-xs text-foreground/50">
            Drag rows in the list to reorder pipeline positions (updates all sort orders).
          </p>
        </div>
      )}
    </div>
  )
}
