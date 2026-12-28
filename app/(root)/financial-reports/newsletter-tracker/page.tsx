import PermissionGate from '@/components/permission-gate'
import { ModuleKey } from '@/lib/constants'
import React from 'react'
import Index from '@/features/reports-newsletter-tracker'
import Loading from '@/components/ui/loading'
import { Suspense } from 'react'

const page = () => {
  return (
    <PermissionGate moduleKey={ModuleKey.NEWSLETTER_TRACKER}>
      <Suspense fallback={<Loading />}>
        <Index />
      </Suspense>
    </PermissionGate>
  )
}

export default page
