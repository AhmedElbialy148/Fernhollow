'use client';

import type { ReactNode } from 'react';
import type { ModuleKey } from '@/lib/constants';
import { usePermissions } from '@/hooks/usePermissions';
import { PageLoadingShimmer } from '@/components/ui/page-loading-shimmer';
import Unauthorized from './unauthorized';

interface PermissionGateProps {
  moduleKey: ModuleKey;
  children: ReactNode;
}

/** Renders children only when the user has `can_view` for the given module; otherwise shows `<Unauthorized />`. */
export default function PermissionGate({ moduleKey, children }: PermissionGateProps) {
  const { canView, isLoading } = usePermissions();

  if (isLoading) {
    return <PageLoadingShimmer />;
  }

  if (!canView(moduleKey)) return <Unauthorized />;

  return <>{children}</>;
}
