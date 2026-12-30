'use client';

import { useState } from 'react';
import { useLatestError } from './useLatestError';
import { Org, OrgType } from '@/lib/types';
import { buildQueryParams } from '@/lib/utils';

interface GetOrgsResponse {
  data: Org[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Query params for GET /api/orgs/with-facets (investor table; server filters + sort + pagination). */
export interface GetInvestorOrgsWithFacetsParams {
  search?: string;
  name_search?: string;
  email_search?: string;
  /** Restrict to these org UUIDs (comma-separated in query). */
  org_ids?: string[];
  totalInvested_filter_from?: number;
  totalInvested_filter_to?: number;
  projectsCount_filter_from?: number;
  projectsCount_filter_to?: number;
  /** Comma-separated in query; investors with an allocation in any of these project addresses (names). */
  project_names?: string[];
  page?: number;
  limit?: number;
  /** e.g. "name:asc,totalInvested:desc" */
  sort?: string;
}

export interface InvestorOrgsSummary {
  investor_count: number;
  /** Lifetime commitment across every deal, closed ones included. */
  total_invested_sum: number;
  /** Only projects whose status is included in ARV — matches the board's investor capital. */
  total_invested_active_sum: number;
  total_projects_count_sum: number;
}

interface GetInvestorOrgsWithFacetsResponse {
  data: Org[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  uniqueValues?: Record<string, unknown>;
  summary?: InvestorOrgsSummary;
}

interface CreateOrgData {
  name: string;
  org_types: OrgType[];
  /** When provided with adminEmail and adminPassword, creates an admin user for the org */
  adminName?: string;
  adminEmail?: string;
  adminPassword?: string;
  adminPhone?: string;
  color_bg?: string | null;
  color_text?: string | null;
}

export type DeleteOrgResult =
  | { success: true }
  | { success: false; error?: string; relatedProjects?: Array<{ id: string; address: string; status: string }> };

export function useOrgs() {
  const [loading, setLoading] = useState(false);
  const [errorRef, setError] = useLatestError();

  const getAll = async (params?: { 
    org_type?: string; 
    search?: string; 
    page?: number; 
    limit?: number;
    includeAdmins?: boolean;
    includeMembers?: boolean;
    totalInvested?: boolean;
    projectsCount?: boolean;
  }): Promise<GetOrgsResponse | null> => {
    try {
      setLoading(true);
      setError(null);

      const queryParams = buildQueryParams(params);

      const response = await fetch(`/api/orgs?${queryParams.toString()}`);
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to fetch orgs');
        return null;
      }

      return data as GetOrgsResponse;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const getAllInvestorsWithFacets = async (
    params?: GetInvestorOrgsWithFacetsParams
  ): Promise<GetInvestorOrgsWithFacetsResponse | null> => {
    try {
      setLoading(true);
      setError(null);

      // These carry free-text values that contain commas (addresses, "…, LLC FBO …"),
      // so they must go over the wire as repeated params. The route reads them with getAll.
      const queryParams = buildQueryParams(params as Record<string, unknown>, {
        repeatArrayKeys: ['project_names', 'names', 'entity_names', 'emails'],
      });

      const response = await fetch(`/api/orgs/investors-with-facets?${queryParams.toString()}`);
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to fetch investor orgs');
        return null;
      }

      return data as GetInvestorOrgsWithFacetsResponse;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const create = async (orgData: CreateOrgData): Promise<Org | null> => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch('/api/orgs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(orgData),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to create org');
        return null;
      }

      return data as Org;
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
      /** Investor-level maturity as YYYY-MM-DD; empty string or null clears it. */
      note_expiration_date?: string | null;
      /** Investor-level term start as YYYY-MM-DD; seeds new allocations. */
      investment_date?: string | null;
    },
  ): Promise<Org | null> => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`/api/orgs/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || 'Failed to update organization');
        return null;
      }

      return result as Org;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const deleteOrg = async (
    id: string,
    options?: { removeType?: 'contractor' | 'lender' }
  ): Promise<DeleteOrgResult> => {
    try {
      setLoading(true);
      setError(null);

      const url =
        options?.removeType != null
          ? `/api/orgs/${id}?remove_type=${encodeURIComponent(options.removeType)}`
          : `/api/orgs/${id}`;
      const response = await fetch(url, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(data.error || 'Failed to delete organization');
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

  /**
   * Downloads the investor list as CSV from the same faceted endpoint the table reads,
   * so the export honours whatever filters, search and sort are on screen.
   * Returns the blob rather than triggering the download, leaving the filename to the caller.
   */
  const exportInvestorsAsCsv = async (
    params?: GetInvestorOrgsWithFacetsParams,
  ): Promise<{ ok: boolean; blob?: Blob; error?: string }> => {
    try {
      const queryParams = buildQueryParams(
        { ...(params as Record<string, unknown>), export_as: 'csv' },
        { repeatArrayKeys: ['project_names', 'names', 'entity_names', 'emails'] },
      );
      const response = await fetch(`/api/orgs/investors-with-facets?${queryParams.toString()}`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        return { ok: false, error: (data as { error?: string })?.error || response.statusText };
      }
      return { ok: true, blob: await response.blob() };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Export failed' };
    }
  };

  return {
    getAll,
    getAllInvestorsWithFacets,
    exportInvestorsAsCsv,
    create,
    update,
    delete: deleteOrg,
    loading,
    get error() {
      return errorRef.current;
    },
  };
}
