'use client';

import { useEffect } from 'react';
import { usePermissions } from '@/hooks/usePermissions';
import { useRoles } from '@/hooks/useRoles';
import { ModuleKey } from '@/lib/constants';
import { useAppSelector } from '@/lib/store/hooks';

/** Preloads the role list for users who can manage users; others get a 403 from the API. */
export function RolesLoader() {
  const { getRoles, roles, loading } = useRoles();
  const { canView } = usePermissions();
  const { isAuthenticated } = useAppSelector((state) => state.user);
  const canViewRoles = isAuthenticated && canView(ModuleKey.USER_MANAGEMENT);

  useEffect(() => {
    if (canViewRoles && !loading && roles.length === 0) getRoles();
  }, [canViewRoles, getRoles, loading, roles.length]);

  return null;
}
