'use client'

import React, { useState, useEffect } from 'react'
import type { Company } from '@/lib/types'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { Check } from 'lucide-react'
import ColorField from '@/components/design/color/ColorField'
import { ConfigurationFormColorFields } from './configuration-form-color-fields'

interface ConfigurationCompanyDetailsProps {
  company: Company | null
  isEditMode: boolean
  onExitEditMode: () => void
  onSave: (id: string, data: { name?: string; color_bg?: string | null; color_text?: string | null }) => Promise<boolean>
}

export function ConfigurationCompanyDetails({
  company,
  isEditMode,
  onExitEditMode,
  onSave,
}: ConfigurationCompanyDetailsProps) {
  const [editName, setEditName] = useState(company?.name ?? '')
  const [saveLoading, setSaveLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editColorBg, setEditColorBg] = useState<string | undefined>(company?.color_bg ?? undefined)
  const [editColorText, setEditColorText] = useState<string | undefined>(company?.color_text ?? undefined)
  
  useEffect(() => {
    setEditName(company?.name ?? '')
    setEditColorBg(company?.color_bg ?? undefined)
    setEditColorText(company?.color_text ?? undefined)
    setError(null)
  }, [company])

  if (!company) return null

  const handleSave = async () => {
    const name = editName.trim()
    if (!name) {
      setError('Name is required.')
      return
    }
    setError(null)
    setSaveLoading(true)
    try {
      const ok = await onSave(company.id, { name, color_bg: editColorBg ?? null, color_text: editColorText ?? null })
      if (!ok) setError('Failed to update company.')
    } catch {
      setError('Failed to update company.')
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
            placeholder="Company name"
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
            <p className="text-foreground font-medium mt-0.5">{company.name}</p>
          </div>
          <ColorField title="Color" bg={company.color_bg} text={company.color_text} />
        </div>
      )}
    </div>
  )
}
