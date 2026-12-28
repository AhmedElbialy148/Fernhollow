'use client'

import React, { useState, useEffect } from 'react'
import type { RealtorWithAdmin } from '@/hooks'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { Check } from 'lucide-react'
import ColorField from '@/components/design/color/ColorField'
import { ConfigurationFormColorFields } from './configuration-form-color-fields'

interface ConfigurationRealtorDetailsProps {
  realtor: RealtorWithAdmin | null
  isEditMode: boolean
  onExitEditMode: () => void
  onSave: (id: string, data: { name: string; email: string; phone: string | null; color_bg?: string | null; color_text?: string | null }) => Promise<boolean>
}

export function ConfigurationRealtorDetails({
  realtor,
  isEditMode,
  onExitEditMode,
  onSave,
}: ConfigurationRealtorDetailsProps) {
  const admin = realtor?.members?.[0]?.user

  const [editName, setEditName] = useState(admin?.name ?? realtor?.name ?? '')
  const [editEmail, setEditEmail] = useState(admin?.email ?? '')
  const [editPhone, setEditPhone] = useState(admin?.phone ?? '')
  const [saveLoading, setSaveLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editColorBg, setEditColorBg] = useState<string | undefined>(realtor?.color_bg ?? undefined)
  const [editColorText, setEditColorText] = useState<string | undefined>(realtor?.color_text ?? undefined)

  useEffect(() => {
    setEditName(admin?.name ?? realtor?.name ?? '')
    setEditEmail(admin?.email ?? '')
    setEditPhone(admin?.phone ?? '')
    setEditColorBg(realtor?.color_bg ?? undefined)
    setEditColorText(realtor?.color_text ?? undefined)
    setError(null)
  }, [realtor, admin?.name, admin?.email, admin?.phone, realtor?.name])

  if (!realtor) return null

  const handleSave = async () => {
    const name = editName.trim()
    const email = editEmail.trim()
    if (!name) {
      setError('Name is required.')
      return
    }
    if (!email) {
      setError('Email is required.')
      return
    }
    setError(null)
    setSaveLoading(true)
    try {
      const ok = await onSave(realtor.id, {
        name,
        email,
        phone: editPhone.trim() || null,
        color_bg: editColorBg ?? null,
        color_text: editColorText ?? null,
      })
      if (!ok) setError('Failed to update realtor. This email may already be in use.')
    } catch {
      setError('Failed to update realtor.')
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
            placeholder="Admin / contact name"
            label="Name"
            type="text"
            theme="dark"
            size="sm"
            labelPosition="top"
            required
          />
          <GlassInput
            value={editEmail}
            onChange={(e) => setEditEmail(e.target.value)}
            placeholder="Email"
            label="Email"
            type="email"
            theme="dark"
            size="sm"
            labelPosition="top"
            required
          />
          <GlassInput
            value={editPhone}
            onChange={(e) => setEditPhone(e.target.value)}
            placeholder="Phone (optional)"
            label="Phone"
            type="tel"
            theme="dark"
            size="sm"
            labelPosition="top"
            required={false}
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
            <p className="text-foreground font-medium mt-0.5">{admin?.name ?? realtor.name ?? '—'}</p>
          </div>
          <div>
            <p className="text-sm text-foreground/70">Email</p>
            <p className="text-foreground font-medium mt-0.5">{admin?.email ?? '—'}</p>
          </div>
          <div>
            <p className="text-sm text-foreground/70">Phone</p>
            <p className="text-foreground font-medium mt-0.5">{admin?.phone ?? '—'}</p>
          </div>
          <ColorField title="Color" bg={realtor.color_bg} text={realtor.color_text} />
        </div>
      )}
    </div>
  )
}
