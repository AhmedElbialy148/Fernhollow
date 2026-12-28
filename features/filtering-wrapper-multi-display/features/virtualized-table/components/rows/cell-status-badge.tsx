/**
 * Status Badge Component
 * 
 * Purpose: Common component for displaying status as a colored badge
 * Used in: All virtualized tables and status displays across the application
 * Why: Provides consistent status visualization with support for project, allocation, and generic statuses
 */

import React from "react";
import { getStatusBadgeStyle, getStatusDisplayName } from '@/utils/projects/project-status-utils';

interface StatusBadgeProps {
  status: string | null | undefined;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }): React.ReactElement | null => {
  // Handle null/undefined values gracefully
  if (status === null || status === undefined) {
    return React.createElement('span', {
      className: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border bg-gray-100 text-gray-800 border-gray-200'
    }, 'Unknown');
  }
  
  const statusValue = String(status).toLowerCase();
  
  return React.createElement('span', {
    className: `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusBadgeStyle(statusValue)}`
  }, getStatusDisplayName(statusValue));
};
