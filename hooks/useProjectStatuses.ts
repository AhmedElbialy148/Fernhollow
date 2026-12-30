'use client';

import { useState } from 'react';
import { useLatestError } from './useLatestError';
import type { ProjectStatus } from '@/lib/types';
import { buildQueryParams } from '@/lib/utils';

interface GetProjectStatusesResponse {
  data: ProjectStatus[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type DeleteProjectStatusResult =
  | { success: true }
  | { success: false; error?: string; relatedProjects?: Array<{ id: string; address: string; status: string }> };

export function useProjectStatuses() {
  const [loading, setLoading] = useState(false);
  const [errorRef, setError] = useLatestError();

  const getAll = async (params?: { search?: string; page?: number; limit?: number }): Promise<GetProjectStatusesResponse | null> => {
    try {
      setLoading(true);
      setError(null);

      const queryParams = buildQueryParams(params);

      const response = await fetch(`/api/project-statuses?${queryParams.toString()}`);
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to fetch project statuses');
        return null;
      }

      return data as GetProjectStatusesResponse;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const getOneById = async (id: string): Promise<ProjectStatus | null> => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(`/api/project-statuses/${id}`);
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Failed to fetch project status');
        return null;
      }
      return data as ProjectStatus;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const create = async (data: {
    name: string;
    color_bg?: string | null;
    color_text?: string | null;
    sort_order?: number;
    is_default?: boolean;
    /** Whether this status counts toward the portfolio totals (ARV, equity, investor capital). */
    include_in_arv?: boolean;
  }): Promise<ProjectStatus | null> => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch('/api/project-statuses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || 'Failed to create project status');
        return null;
      }

      return result as ProjectStatus;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const update = async (
    id: string,
    data: {
      name?: string;
      color_bg?: string | null;
      color_text?: string | null;
      sort_order?: number;
      is_default?: boolean;
      /** Whether this status counts toward the portfolio totals (ARV, equity, investor capital). */
      include_in_arv?: boolean;
    }
  ): Promise<ProjectStatus | null> => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(`/api/project-statuses/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || 'Failed to update project status');
        return null;
      }
      return result as ProjectStatus;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  /** Sets sort_order to 0..n-1 from the given full ordered id list (must match all rows). */
  const reorder = async (orderedIds: string[]): Promise<boolean> => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch('/api/project-statuses/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedIds }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(result.error || 'Failed to reorder project statuses');
        return false;
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const deleteProjectStatus = async (id: string): Promise<DeleteProjectStatusResult> => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(`/api/project-statuses/${id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Failed to delete project status');
        if (response.status === 409 && Array.isArray(data.relatedProjects)) {
          return { success: false, relatedProjects: data.relatedProjects, error: data.error };
        }
        return { success: false, error: data.error };
      }
      return { success: true };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' };
    } finally {
      setLoading(false);
    }
  };

  return {
    getAll,
    getOneById,
    create,
    update,
    reorder,
    delete: deleteProjectStatus,
    loading,
    get error() {
      return errorRef.current;
    },
  };
}
