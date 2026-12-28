'use client'

/**
 * Keeps a tab selection in the URL so it survives a refresh, a deep link and a shared link.
 *
 * Sibling to {@link useViewMode}, which handles the two-option table/kanban toggle. This one
 * takes an arbitrary list of tab ids, so it fits pages like Configuration that have seven.
 *
 * The page must sit inside a `<Suspense>` boundary — `useSearchParams` requires one in the
 * App Router. Every route using this already has one.
 */

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

interface UseUrlTabOptions<T extends string> {
  /** Allowed tab ids. The first is the default when the param is absent or unrecognised. */
  tabs: readonly T[]
  /** Query-string key. Defaults to `tab`. */
  paramName?: string
}

interface UseUrlTabReturn<T extends string> {
  activeTab: T
  setActiveTab: (tab: T) => void
}

/**
 * @example
 * const { activeTab, setActiveTab } = useUrlTab({ tabs: ['companies', 'lenders'] })
 * // ?tab=lenders
 */
export function useUrlTab<T extends string>({
  tabs,
  paramName = 'tab',
}: UseUrlTabOptions<T>): UseUrlTabReturn<T> {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  /**
   * Validated against the allowed list rather than trusted: the param is user-editable, and
   * an unrecognised value would otherwise select a tab that renders nothing.
   */
  const resolveFromUrl = useCallback((): T => {
    const raw = searchParams.get(paramName)
    return raw && (tabs as readonly string[]).includes(raw) ? (raw as T) : tabs[0]
  }, [searchParams, paramName, tabs])

  const [activeTab, setActiveTabState] = useState<T>(resolveFromUrl)

  useEffect(
    function syncTabFromUrl() {
      // Covers back/forward and any other external URL change. Guarded so it does not
      // re-render on every searchParams identity change.
      const fromUrl = resolveFromUrl()
      if (fromUrl !== activeTab) setActiveTabState(fromUrl)
    },
    [resolveFromUrl, activeTab],
  )

  const setActiveTab = useCallback(
    (tab: T) => {
      setActiveTabState(tab)
      const params = new URLSearchParams(searchParams.toString())
      // The default tab leaves the URL clean rather than pinning ?tab=companies on it.
      if (tab === tabs[0]) params.delete(paramName)
      else params.set(paramName, tab)
      const qs = params.toString()
      // `replace`, not `push`: with seven tabs, pushing would bury the previous page under
      // one history entry per click, so leaving the page needs seven presses of Back.
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [searchParams, pathname, router, paramName, tabs],
  )

  return { activeTab, setActiveTab }
}
