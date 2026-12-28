'use client'

import React, { useEffect, useState } from 'react'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { Check } from 'lucide-react'
import { useOrgs } from '@/hooks'
import { OrgTypeEnum } from '@/lib/constants'
import { ConfigurationFormColorFields } from './configuration-form-color-fields'

interface ConfigurationAddRealtorProps {
  onSuccess?: (created?: { id: string }) => void
  onCancel?: () => void
  /** Prefills the display name field only. */
  initialName?: string
}

export function ConfigurationAddRealtor({ onSuccess, onCancel, initialName }: ConfigurationAddRealtorProps) {
  const orgsHook = useOrgs()
  const [name, setName] = useState(initialName ?? '')
  useEffect(() => {
    setName(initialName ?? '')
  }, [initialName])
  const [email, setEmail] = useState('')
  // const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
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
    if (!email.trim()) {
      setError('Email is required.')
      return
    }
    // if (!password) {
    //   setError('Password is required.')
    //   return
    // }
    setSubmitting(true)
    try {
      const org = await orgsHook.create({
        name: name.trim(),
        org_types: [OrgTypeEnum.REALTOR],
        adminName: name.trim(),
        adminEmail: email.trim(),
        // adminPassword: password,
        adminPhone: phone.trim() || undefined,
        color_bg: colorBg ?? null,
        color_text: colorText ?? null,
      })
      if (org) {
        onSuccess?.(org)
      } else {
        setError(orgsHook.error ?? 'Failed to create realtor.')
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
          {submitting ? 'Creating…' : 'Create Realtor'}
        </PrimaryButton>
      </div>
      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2 px-4">{error}</div>
      )}
      <div className="space-y-4 px-4 pb-4 pt-0">
      <GlassInput
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Enter realtor name"
        label="Name"
        type="text"
        theme="dark"
        size="sm"
        labelPosition="top"
        required={false}
      />
      <GlassInput
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Enter email"
        label="Email"
        type="email"
        theme="dark"
        size="sm"
        labelPosition="top"
        required={false}
      />
      {/* <GlassInput
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Enter password"
        label="Password"
        type="password"
        theme="dark"
        size="sm"
        labelPosition="top"
        required={false}
      /> */}
      <GlassInput
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="Enter phone (optional)"
        label="Phone (optional)"
        type="tel"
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
