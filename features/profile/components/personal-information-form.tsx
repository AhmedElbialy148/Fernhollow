'use client'

import React, { useState } from 'react'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import { User, Phone, Lock, Save, Edit, Mail, LockKeyhole } from 'lucide-react'
import { User as UserType } from '@/lib/types'

interface PersonalInformationFormProps {
  user: UserType
  onSave?: (data: { name: string; email: string; phone: string; password: string }) => Promise<void>
}

const PersonalInformationForm = ({ user, onSave }: PersonalInformationFormProps) => {
  const [isEditing, setIsEditing] = useState(false)
  const [name, setName] = useState(user?.name || '')
  const [email, setEmail] = useState(user?.email || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isPasswordFieldActive = password.length > 0
  const isConfirmPasswordRequired = isPasswordFieldActive

  const validate = (): string | null => {
    if (password.trim() && !confirmPassword.trim()) {
      return 'Please confirm your password.'
    }
    if (password.trim() && confirmPassword.trim() && password !== confirmPassword) {
      return 'Passwords do not match.'
    }
    if (password.trim() && password.length < 6) {
      return 'Password must be at least 6 characters.'
    }
    return null
  }

  const handleSave = async () => {
    setError(null)
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }
    setIsSaving(true)

    try {
      if (onSave) {
        await onSave({ name, email, phone, password })
      }
      setIsEditing(false)
      setPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes')
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancel = () => {
    setName(user?.name || '')
    setEmail(user?.email || '')
    setPhone(user?.phone || '')
    setPassword('')
    setConfirmPassword('')
    setError(null)
    setIsEditing(false)
  }

  return (
    <div className="space-y-4 p-4">
      {error && (
        <div className="sticky top-0 left-0 right-0 z-50 bg-red-100 text-destructive dark:text-red-500 text-sm p-2 flex items-center justify-between gap-2 border border-destructive/20 rounded-md">
          <span className="flex-1">{error}</span>
        </div>
      )}

      <div className="space-y-4">
        <GlassInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter your name"
          label="Name"
          type="text"
          theme="dark"
          size="sm"
          labelPosition="top"
          required={false}
          leftIcon={User}
          disabled={!isEditing}
        />

        <GlassInput
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter your email"
          label="Email"
          type="email"
          theme="dark"
          size="sm"
          labelPosition="top"
          required={false}
          leftIcon={Mail}
          disabled={!isEditing}
        />

        <GlassInput
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Enter your phone number"
          label="Phone"
          type="tel"
          theme="dark"
          size="sm"
          labelPosition="top"
          required={false}
          leftIcon={Phone}
          disabled={!isEditing}
        />

        <GlassInput
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={isEditing ? "Enter new password (leave blank to keep current)" : "••••••••"}
          label="Password"
          type="password"
          theme="dark"
          size="sm"
          labelPosition="top"
          required={false}
          leftIcon={Lock}
          rightIcon={!isEditing ? null : undefined}
          disabled={!isEditing}
        />
        {/* Confirm password: always in DOM when editing so we can animate in/out */}
        {isEditing && (
          <div
            className="overflow-hidden transition-[max-height,opacity] duration-300 ease-out"
            style={{
              maxHeight: isPasswordFieldActive ? 120 : 0,
              opacity: isPasswordFieldActive ? 1 : 0,
            }}
          >
            <GlassInput
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              label="Confirm password"
              type="password"
              theme="dark"
              size="sm"
              labelPosition="top"
              required={isConfirmPasswordRequired}
              leftIcon={LockKeyhole}
              disabled={!isPasswordFieldActive}
            />
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        {!isEditing ? (
          <PrimaryButton
            onClick={() => setIsEditing(true)}
            variant="primary"
            size="sm"
            icon={Edit}
            iconPosition="left"
          >
            Edit
          </PrimaryButton>
        ) : (
          <>
            <PrimaryButton
              onClick={handleCancel}
              variant="secondary"
              size="sm"
              disabled={isSaving}
            >
              Cancel
            </PrimaryButton>
            <PrimaryButton
              onClick={handleSave}
              variant="primary"
              size="sm"
              icon={Save}
              iconPosition="left"
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : 'Save'}
            </PrimaryButton>
          </>
        )}
      </div>
    </div>
  )
}

export default PersonalInformationForm
