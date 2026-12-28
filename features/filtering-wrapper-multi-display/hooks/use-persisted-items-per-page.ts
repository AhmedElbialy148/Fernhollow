"use client";

/**
 * usePersistedItemsPerPage — persisted table page size (localStorage)
 *
 * Purpose: Allowed page-size options, client-only hydration, and persistence.
 * Used in: Pages using FilteringWrapper with `itemsPerPageOptions` (investors, financial reports).
 */

import { useCallback, useEffect, useState } from "react";

/** Default selectable page sizes for Fernhollow tables using `usePersistedItemsPerPage`. */
export const ITEMS_PER_PAGE_OPTIONS = [25, 50, 100, 1000] as const;

const DEFAULT_STORAGE_KEY = "items-per-page";

function readStoredItemsPerPage(
  storageKey: string,
  options: readonly number[],
  fallback: number,
): number {
  if (typeof window === "undefined") {
    return fallback;
  }
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) {
      return fallback;
    }
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n) || !options.includes(n)) {
      return fallback;
    }
    return n;
  } catch {
    return fallback;
  }
}

function writeStoredItemsPerPage(storageKey: string, size: number): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    localStorage.setItem(storageKey, String(size));
  } catch {
    // ignore quota / private mode
  }
}

export interface UsePersistedItemsPerPageParams {
  options: readonly number[];
  fallback?: number;
  storageKey?: string;
}

export interface UsePersistedItemsPerPageResult {
  itemsPerPage: number;
  onItemsPerPageChange: (size: number) => void;
}

/**
 * Manages items-per-page state with localStorage hydration after mount.
 */
export function usePersistedItemsPerPage(
  params: UsePersistedItemsPerPageParams,
): UsePersistedItemsPerPageResult {
  const { options, storageKey = DEFAULT_STORAGE_KEY } = params;
  const fallback = params.fallback ?? options[0] ?? 25;

  const optionsSignature = options.join(",");

  const [itemsPerPage, setItemsPerPage] = useState<number>(fallback);

  useEffect(() => {
    setItemsPerPage(readStoredItemsPerPage(storageKey, options, fallback));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- options tracked via optionsSignature
  }, [storageKey, fallback, optionsSignature]);

  const onItemsPerPageChange = useCallback(
    (size: number) => {
      setItemsPerPage(size);
      writeStoredItemsPerPage(storageKey, size);
    },
    [storageKey],
  );

  return {
    itemsPerPage,
    onItemsPerPageChange,
  };
}
