'use client'

import React from 'react'
import { Building2, FileCheck, Handshake, HardHat, Home, Tag } from 'lucide-react'
import type { ConfigurationEntityCreateMode } from './types'

export interface ConfigurationCreateModeMetadata {
  headerText: string
  descriptionText: string
  icon: React.ReactNode
}

const iconClass = 'w-full h-full text-foreground/10'

export const CONFIGURATION_CREATE_MODE_METADATA: Record<
  ConfigurationEntityCreateMode,
  ConfigurationCreateModeMetadata
> = {
  companies: {
    headerText: 'Add company',
    descriptionText: 'Create a new company record. It will be available across the app after you save.',
    icon: <Building2 className={iconClass} />,
  },
  lenders: {
    headerText: 'Add lender',
    descriptionText: 'Create a new lender organization.',
    icon: <Handshake className={iconClass} />,
  },
  realtors: {
    headerText: 'Add realtor',
    descriptionText: 'Create a new realtor with contact details.',
    icon: <Home className={iconClass} />,
  },
  contractors: {
    headerText: 'Add contractor',
    descriptionText: 'Create a new contractor organization.',
    icon: <HardHat className={iconClass} />,
  },
  titleCompanies: {
    headerText: 'Add title company',
    descriptionText: 'Create a new title company. It can be linked to projects after creation.',
    icon: <FileCheck className={iconClass} />,
  },
  projectStatuses: {
    headerText: 'Add project status',
    descriptionText:
      'Create a new pipeline status. It appears in the board column order after you set sort order or drag-order in Admin → Configuration.',
    icon: <Tag className={iconClass} />,
  },
}

export function getConfigurationCreateModeMetadata(
  mode: ConfigurationEntityCreateMode
): ConfigurationCreateModeMetadata {
  return CONFIGURATION_CREATE_MODE_METADATA[mode]
}
