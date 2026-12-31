'use client'

import React, { useState, useEffect } from 'react'
import { AdminUserTableItem } from '../config/table-config'
import UserEditForm from './edit-slider/user-edit-form'
import PrimaryButton from '@/components/design/primary-button'
import { Check } from 'lucide-react'
import { useAppSelector } from '@/lib/store/hooks'
import { useUsers } from '@/hooks'
import type { User } from '@/lib/types'

interface UserSliderEditContainerProps {
  selectedUser: AdminUserTableItem | null
  onSuccess?: (updatedUser: User) => void
  /** Leaves edit mode without saving. Replaces the old header back-arrow. */
  onCancel?: () => void
}

/** The table shows 'N/A' for a missing name or email. The form must not save that as the value. */
function toFormData(user: AdminUserTableItem): AdminUserTableItem {
  const orEmpty = (value: string) => (value === 'N/A' ? '' : value)
  return { ...user, name: orEmpty(user.name), email: orEmpty(user.email) }
}

const UserSliderEditContainer = ({ selectedUser, onSuccess, onCancel }: UserSliderEditContainerProps) => {
  const roles = useAppSelector((state) => state.role.roles)
  const usersHook = useUsers()
  const [formData, setFormData] = useState<AdminUserTableItem>(selectedUser ? toFormData(selectedUser) : {} as AdminUserTableItem)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Update formData when selectedUser changes
  useEffect(() => {
    if (selectedUser) {
      setFormData(toFormData(selectedUser))
      setError(null)
    }
  }, [selectedUser])

  if (!selectedUser) {
    return null
  }

  const handleApply = async () => {
    const roleId = formData.role
      ? roles.find(
          (r) =>
            (r.name || r.key) === formData.role ||
            (r.name || r.key)?.toLowerCase() === formData.role?.toLowerCase()
        )?.id
      : undefined
    const saved = toFormData(selectedUser)
    const payload = {
      ...(formData.name !== saved.name && { name: formData.name }),
      ...(formData.email !== saved.email && { email: formData.email }),
      phone: formData.phone || null,
      ...(roleId && formData.role !== saved.role && { role_id: roleId, org_id: saved.org_id }),
    }
    setError(null)
    setIsSubmitting(true)
    try {
      const updated = await usersHook.update(selectedUser.id, payload)
      if (updated) {
        onSuccess?.(updated)
      } else {
        setError(usersHook.error ?? 'Failed to update user.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className='space-y-4'>
      {/* Apply Button */}
      <div className="flex gap-2 justify-end sticky top-1 bg-background/70 backdrop-blur-lg z-10 p-2">
        <PrimaryButton
          onClick={onCancel}
          variant="secondary"
          size="sm"
        >
          Cancel
        </PrimaryButton>
        <PrimaryButton
          onClick={handleApply}
          disabled={isSubmitting}
          variant="primary"
          size="sm"
          icon={Check}
          iconPosition="right"
        >
          {isSubmitting ? 'Saving…' : 'Save'}
        </PrimaryButton>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 text-destructive text-sm p-2">{error}</div>
      )}

      <div className="space-y-4 p-4">
      {/* User Edit Form */}
      <UserEditForm
        selectedUser={selectedUser}
        formData={formData}
        setFormData={setFormData}
        roleOptions={roles}
      />
      </div>
    </div>
  )
}

export default UserSliderEditContainer
