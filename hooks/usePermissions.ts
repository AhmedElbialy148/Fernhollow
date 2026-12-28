'use client';

import { useCallback } from 'react';
import { useAppSelector } from '@/lib/store/hooks';
import type { ModuleKey } from '@/lib/constants';
import type { ModulePermissions } from '@/lib/types';

interface UsePermissionsReturn {
  permissions: ModulePermissions;
  /** True while session / user data (including permissions) is still being resolved. */
  isLoading: boolean;
  canView: (key: ModuleKey) => boolean;
  canCreate: (key: ModuleKey) => boolean;
  canEdit: (key: ModuleKey) => boolean;
  canDelete: (key: ModuleKey) => boolean;
}

/** Read the current user's module permissions from Redux. */
export function usePermissions(): UsePermissionsReturn {
  const permissions = useAppSelector((state) => state.user.permissions);
  const isLoading = useAppSelector((state) => state.user.isLoading);

  const canView = useCallback(
    (key: ModuleKey) => permissions[key]?.can_view === true,
    [permissions],
  );

  const canCreate = useCallback(
    (key: ModuleKey) => permissions[key]?.can_create === true,
    [permissions],
  );

  const canEdit = useCallback(
    (key: ModuleKey) => permissions[key]?.can_edit === true,
    [permissions],
  );

  const canDelete = useCallback(
    (key: ModuleKey) => permissions[key]?.can_delete === true,
    [permissions],
  );

  return { permissions, isLoading, canView, canCreate, canEdit, canDelete };
}
