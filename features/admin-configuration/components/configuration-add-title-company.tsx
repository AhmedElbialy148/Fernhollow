'use client'

import React, { useEffect, useState } from 'react'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { Check } from 'lucide-react'
import { useTitleCompanies } from '@/hooks'
import type { TitleCompany } from '@/lib/types'
import { ConfigurationFormColorFields } from './configuration-form-color-fields'

interface ConfigurationAddTitleCompanyProps {
  onSuccess?: (created?: TitleCompany) => void
  onCancel?: () => void
  initialName?: string
}

export function ConfigurationAddTitleCompany({ onSuccess, onCancel, initialName }: ConfigurationAddTitleCompanyProps) {
  const titleCompaniesHook = useTitleCompanies()
  const [name, setName] = useState(initialName ?? '')
  useEffect(() => {
    setName(initialName ?? '')
  }, [initialName])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [colorBg, setColorBg] = useState<string | undefined>('transparent')
  const [colorText, setColorText] = useState<string | undefined>(undefined)

  const handleSubmit = async () => {
    setError(null)
    if (!name.trim()) {
      setError('Name is required.')
      return
    }
    setSubmitting(true)
    try {
      const result = await titleCompaniesHook.create({
        name: name.trim(),
        color_bg: colorBg ?? null,
        color_text: colorText ?? null,
      })
      if (result) {
        setName('')
        onSuccess?.(result)
      } else {
        setError(titleCompaniesHook.error ?? 'Failed to create title company.')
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
          {submitting ? 'Creating…' : 'Create Title Company'}
        </PrimaryButton>
      </div>
      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2 px-4">{error}</div>
      )}
      <div className="space-y-4 px-4 pb-4 pt-0">
      <GlassInput
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Enter title company name"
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
      </div>
    </div>
  )
}
