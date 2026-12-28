import PermissionGate from '@/components/permission-gate'
import { ModuleKey } from '@/lib/constants'
import Index from '@/features/admin-user-management'
import React, { Suspense } from 'react'
import Loading from '@/components/ui/loading'

const page = () => {
  return (
    <PermissionGate moduleKey={ModuleKey.USER_MANAGEMENT}>
      <Suspense fallback={<Loading />}>
        <Index />
      </Suspense>
    </PermissionGate>
  )
}

export default page
