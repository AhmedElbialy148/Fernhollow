'use client'

import React, { useState } from 'react'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { Check } from 'lucide-react'
import { useProjectStatuses } from '@/hooks'
import type { ProjectStatus } from '@/lib/types'
import { ConfigurationFormColorFields } from './configuration-form-color-fields'

interface ConfigurationAddProjectStatusProps {
  onSuccess?: (created?: ProjectStatus) => void
  onCancel?: () => void
  initialName?: string
  /** Next `sort_order` for the new row. If omitted, computed from a fresh list fetch. */
  nextSortOrder?: number
}

export function ConfigurationAddProjectStatus({
  onSuccess,
  onCancel,
  initialName,
  nextSortOrder,
}: ConfigurationAddProjectStatusProps) {
  const statusesHook = useProjectStatuses()
  const [name, setName] = useState(initialName ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [colorBg, setColorBg] = useState<string | undefined>('transparent')
  const [colorText, setColorText] = useState<string | undefined>(undefined)
  const [isDefault, setIsDefault] = useState(false)
  // Defaults to true: a new status counts toward the portfolio totals unless opted out.
  const [includeInArv, setIncludeInArv] = useState(true)

  const handleSubmit = async () => {
    setError(null)
    if (!name.trim()) {
      setError('Name is required.')
      return
    }
    setSubmitting(true)
    try {
      let sortOrder = nextSortOrder
      if (sortOrder === undefined) {
        const list = await statusesHook.getAll({ limit: 1000 })
        const rows = list?.data ?? []
        sortOrder =
          rows.length === 0 ? 0 : Math.max(...rows.map((s) => s.sort_order), 0) + 1
      }
      const result = await statusesHook.create({
        name: name.trim(),
        color_bg: colorBg ?? null,
        color_text: colorText ?? null,
        sort_order: sortOrder,
        is_default: isDefault,
        include_in_arv: includeInArv,
      })
      if (result) {
        setName('')
        onSuccess?.(result)
      } else {
        setError(statusesHook.error ?? 'Failed to create project status.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 justify-end sticky top-1 bg-background/70 backdrop-blur-lg z-10 p-2">
        {onCancel && (
          <PrimaryButton
            onClick={onCancel}
            variant="secondary"
            size="sm"
          >
            Cancel
          </PrimaryButton>
        )}
        <PrimaryButton
          onClick={handleSubmit}
          disabled={submitting}
          variant="primary"
          size="sm"
          icon={Check}
          iconPosition="right"
        >
          {submitting ? 'Creating…' : 'Create status'}
        </PrimaryButton>
      </div>
      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2 px-4">{error}</div>
      )}
      <div className="space-y-4 px-4 pb-4 pt-0">
        <GlassInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Status name"
          label="Name"
          type="text"
          theme="dark"
          size="sm"
          labelPosition="top"
          required={false}
        />
        <ConfigurationFormColorFields
          colorBg={colorBg}
          colorText={colorText}
          onColorBgChange={setColorBg}
          onColorTextChange={setColorText}
        />
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="rounded border-foreground/20"
          />
          Set as default for new projects
        </label>

        <label className="flex items-start gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={includeInArv}
            onChange={(e) => setIncludeInArv(e.target.checked)}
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
      </div>
    </div>
  )
}
