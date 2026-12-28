/**
 * dashboard Page Route
 * 
 * Purpose: Next.js page entry for /dashboard
 * Used in: App router — app/(root)/dashboard/page.tsx
 * Why: Wraps the dashboard feature index with PermissionGate
 *      so only users with DASHBOARD permission can access it
 * 
 * Steps:
 * 1. Gate on DASHBOARD module permission
 * 2. Render the dashboard Index component
 */

import PermissionGate from '@/components/permission-gate'
import { ModuleKey } from '@/lib/constants'
import Index from '@/features/dashboard'

const page = () => {
  return (
    <PermissionGate moduleKey={ModuleKey.DASHBOARD}>
      <Index />
    </PermissionGate>
  )
}

export default page
