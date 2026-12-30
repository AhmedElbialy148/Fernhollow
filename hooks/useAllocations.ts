'use client';

import { useState } from 'react';
import { useLatestError } from './useLatestError';
import { Allocation } from '@/lib/types';
import { buildQueryParams } from '@/lib/utils';
import type { UniqueValueItem } from '@/features/filtering-wrapper-multi-display/types';

interface GetAllocationsParams {
  userIds?: string[];
  projectIds?: string[];
  /** Filter by investor org IDs (internal admin only). API param: investorOrgIds (comma-separated). */
  investorOrgIds?: string[];
  daysLeft?: number;
  page?: number;
  limit?: number;
}

interface GetAllocationsResponse {
  data: Allocation[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Params for GET /api/allocations/facets (newsletter tracker & note-expirations: server-side search/filter/sort/pagination). */
export interface GetAllocationsWithFacetsParams {
  /** report=newsletter (default) | expirations */
  report?: "newsletter" | "expirations";
  search?: string;
  sort?: string;
  page?: number;
  limit?: number;
  company_search?: string;
  investor_search?: string;
  property_search?: string;
  email_search?: string;
  /** Multi-select company filter (facet dropdown); API param: company_ids, comma-separated UUIDs */
  company_ids?: string[];
  /** Multi-select investor filter (facet dropdown); API param: investor_ids, comma-separated UUIDs */
  investor_ids?: string[];
  /** Note-expirations: filter by expiration date range (ISO date string) */
  expiration_date_start?: string;
  expiration_date_end?: string;
}

/** Response from GET /api/allocations/facets. No summary. data shape depends on report (newsletter vs expirations). */
export interface GetAllocationsWithFacetsResponse {
  data: Array<
    | { id?: string; company: string; investor: string; property: string; email: string }
    | {
        id: string;
        company: string;
        investor: string;
        property: string;
        inv_amount: number;
        rate: number;
        expiration_date: string | null;
        days_until_expiration: number | null;
        contact_info: string;
      }
  >;
  total: number;
  uniqueValues?: Record<string, UniqueValueItem[]>;
}

interface CreateAllocationData {
  investor_org_id: string;
  project_id: string;
  company_id?: string | null;
  allocation_amount: number;
  interest_rate_percentage: number;
  investment_method: string;
  investment_type: string;
  profit_split_percentage?: number;
  payment_term: string;
  note_maturity_date?: string;
  investment_date?: string;
}

type UpdateAllocationData = Partial<CreateAllocationData> & { status?: string; inactive_date?: string | null };

export interface UseAllocationsReturn {
  getAll: (params?: GetAllocationsParams) => Promise<GetAllocationsResponse | null>;
  getAllWithFacets: (params?: GetAllocationsWithFacetsParams) => Promise<GetAllocationsWithFacetsResponse | null>;
  /** Fetches CSV from GET /api/allocations/facets?export_as=csv with same params. Returns { ok, blob, error }. */
  exportAsCsv: (params?: GetAllocationsWithFacetsParams) => Promise<{ ok: boolean; blob?: Blob; error?: string }>;
  getOneById: (id: string) => Promise<Allocation | null>;
  create: (data: CreateAllocationData) => Promise<Allocation | null>;
  createBulk: (items: CreateAllocationData[]) => Promise<Allocation[] | null>;
  update: (id: string, data: UpdateAllocationData) => Promise<Allocation | null>;
  updateBulk: (updates: Array<{ id: string } & UpdateAllocationData>) => Promise<Allocation[] | null>;
  delete: (id: string) => Promise<boolean>;
  loading: boolean;
  error: string | null;
}

export function useAllocations(): UseAllocationsReturn {
  const [loading, setLoading] = useState(false);
  const [errorRef, setError] = useLatestError();

  const getAll = async (params?: GetAllocationsParams): Promise<GetAllocationsResponse | null> => {
    try {
      setLoading(true);
      setError(null);

      const queryParams = buildQueryParams(params);

      const response = await fetch(`/api/allocations?${queryParams.toString()}`);
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to fetch allocations');
        return null;
      }

      return data as GetAllocationsResponse;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const getAllWithFacets = async (params?: GetAllocationsWithFacetsParams): Promise<GetAllocationsWithFacetsResponse | null> => {
    try {
      setLoading(true);
      setError(null);
      const queryParams = buildQueryParams(params as Record<string, any>);
      const response = await fetch(`/api/allocations/facets?${queryParams.toString()}`);
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Failed to fetch allocations');
        return null;
      }
      return data as GetAllocationsWithFacetsResponse;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const exportAsCsv = async (params?: GetAllocationsWithFacetsParams): Promise<{ ok: boolean; blob?: Blob; error?: string }> => {
    try {
      const queryParams = buildQueryParams({ ...params, export_as: 'csv' } as Record<string, any>);
      const response = await fetch(`/api/allocations/facets?${queryParams.toString()}`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        return { ok: false, error: (data as { error?: string })?.error || response.statusText };
      }
      const blob = await response.blob();
      return { ok: true, blob };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Export failed' };
    }
  };

  const getOneById = async (id: string): Promise<Allocation | null> => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`/api/allocations/${id}`);
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to fetch allocation');
        return null;
      }

      return data as Allocation;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const create = async (allocationData: CreateAllocationData): Promise<Allocation | null> => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch('/api/allocations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(allocationData),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to create allocation');
        return null;
      }

      return data as Allocation;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  /** Create multiple allocations in one request. Returns created allocations or null on error. */
  const createBulk = async (items: CreateAllocationData[]): Promise<Allocation[] | null> => {
    try {
      setLoading(true);
      setError(null);

      if (items.length === 0) return [];

      const response = await fetch('/api/allocations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(items),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to create allocations');
        return null;
      }

      return (data.data ?? data) as Allocation[];
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const update = async (id: string, allocationData: UpdateAllocationData): Promise<Allocation | null> => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`/api/allocations/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(allocationData),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to update allocation');
        return null;
      }

      return data as Allocation;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  /** Update multiple allocations in one request. Returns updated allocations or null on error. */
  const updateBulk = async (updates: Array<{ id: string } & UpdateAllocationData>): Promise<Allocation[] | null> => {
    try {
      setLoading(true);
      setError(null);

      if (updates.length === 0) return [];

      const response = await fetch('/api/allocations/bulk', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ updates }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to update allocations');
        return null;
      }

      return (data.data ?? data) as Allocation[];
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const deleteAllocation = async (id: string): Promise<boolean> => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`/api/allocations/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || 'Failed to delete allocation');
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

  return {
    getAll,
    getAllWithFacets,
    exportAsCsv,
    getOneById,
    create,
    createBulk,
    update,
    updateBulk,
    delete: deleteAllocation,
    loading,
    get error() {
      return errorRef.current;
    },
  };
}

