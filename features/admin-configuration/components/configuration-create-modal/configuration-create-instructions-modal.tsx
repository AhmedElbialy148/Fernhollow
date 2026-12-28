'use client'

import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import InstructionsModalListings from '@/components/design/InstructionsModalListings'
import { ConfigurationAddFormByMode } from './configuration-add-form-by-mode'
import { getConfigurationCreateModeMetadata } from './mode-metadata'
import type { ConfigurationCreateInstructionsModalProps } from './types'

/** z-index above RightSlider (~101) so the overlay is viewport-fixed, not clipped by transformed ancestors. */
const PORTAL_OVERLAY_Z = 'z-[102]'

export function ConfigurationCreateInstructionsModal({
  showModal,
  setShowModal,
  mode,
  initialName,
  onSuccess,
  onEntityCreated,
  height = 'h-screen lg:h-fit',
}: ConfigurationCreateInstructionsModalProps) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!showModal || !mounted) return null

  const { headerText, descriptionText, icon } = getConfigurationCreateModeMetadata(mode)

  const handleFormSuccess = () => {
    onSuccess?.()
    setShowModal(false)
  }

  const handleCancel = () => {
    setShowModal(false)
  }

  return createPortal(
    <InstructionsModalListings
      height={height}
      showInstructionsModal={showModal}
      setShowInstructionsModal={setShowModal}
      headerText={headerText}
      descriptionText={descriptionText}
      icon={icon}
      overlayClassName={PORTAL_OVERLAY_Z}
    >
      <ConfigurationAddFormByMode
        key={`${mode}-${initialName ?? ''}`}
        mode={mode}
        initialName={initialName}
        onSuccess={handleFormSuccess}
        onCancel={handleCancel}
        onEntityCreated={onEntityCreated}
      />
    </InstructionsModalListings>,
    document.body
  )
}
