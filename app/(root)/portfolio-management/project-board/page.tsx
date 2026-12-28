import PermissionGate from '@/components/permission-gate'
import { ModuleKey } from '@/lib/constants'
import Index from '@/features/portfolio-project-board'
import React, { Suspense } from 'react'
import Loading from '@/components/ui/loading'

const page = () => {
  return (
    <PermissionGate moduleKey={ModuleKey.PROJECT_BOARD}>
      <Suspense fallback={<Loading />}>
        <Index />
      </Suspense>
    </PermissionGate>
  )
}

export default page
