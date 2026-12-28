'use client'

import React from 'react'
import { ConfigurationAddCompany } from '../configuration-add-company'
import { ConfigurationAddOrg } from '../configuration-add-org'
import { ConfigurationAddRealtor } from '../configuration-add-realtor'
import { ConfigurationAddTitleCompany } from '../configuration-add-title-company'
import { ConfigurationAddProjectStatus } from '../configuration-add-project-status'
import type { ConfigurationAddFormByModeProps } from './types'

export function ConfigurationAddFormByMode({
  mode,
  onSuccess,
  onCancel,
  initialName,
  onEntityCreated,
}: ConfigurationAddFormByModeProps) {
  switch (mode) {
    case 'companies':
      return (
        <ConfigurationAddCompany
          onSuccess={(created) => {
            if (created) {
              onEntityCreated?.({ mode: 'companies', record: { id: created.id } })
            }
            onSuccess?.()
          }}
          onCancel={onCancel}
          initialName={initialName}
        />
      )
    case 'contractors':
      return (
        <ConfigurationAddOrg
          orgType="contractor"
          onSuccess={(created) => {
            if (created) {
              onEntityCreated?.({ mode: 'contractors', record: { id: created.id } })
            }
            onSuccess?.()
          }}
          onCancel={onCancel}
          initialName={initialName}
        />
      )
    case 'lenders':
      return (
        <ConfigurationAddOrg
          orgType="lender"
          onSuccess={(created) => {
            if (created) {
              onEntityCreated?.({ mode: 'lenders', record: { id: created.id } })
            }
            onSuccess?.()
          }}
          onCancel={onCancel}
          initialName={initialName}
        />
      )
    case 'realtors':
      return (
        <ConfigurationAddRealtor
          onSuccess={(created) => {
            if (created) {
              onEntityCreated?.({ mode: 'realtors', record: { id: created.id } })
            }
            onSuccess?.()
          }}
          onCancel={onCancel}
          initialName={initialName}
        />
      )
    case 'titleCompanies':
      return (
        <ConfigurationAddTitleCompany
          onSuccess={(created) => {
            if (created) {
              onEntityCreated?.({ mode: 'titleCompanies', record: { id: created.id } })
            }
            onSuccess?.()
          }}
          onCancel={onCancel}
          initialName={initialName}
        />
      )
    case 'projectStatuses':
      return (
        <ConfigurationAddProjectStatus
          onSuccess={(created) => {
            if (created) {
              onEntityCreated?.({ mode: 'projectStatuses', record: { id: created.id } })
            }
            onSuccess?.()
          }}
          onCancel={onCancel}
          initialName={initialName}
        />
      )
    default:
      return null
  }
}
