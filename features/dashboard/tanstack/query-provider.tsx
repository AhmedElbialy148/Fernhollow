/**
 * Dashboard Query Client Provider
 * 
 * Purpose: Provides TanStack Query context to dashboard child components
 * Used in: features/dashboard/index.tsx as a wrapper around DashboardPageContent
 * Why: TanStack Query requires QueryClientProvider to enable useQuery hooks
 * 
 * Steps:
 * 1. Create a stable QueryClient instance via useState (avoids re-creation on re-render)
 * 2. Wrap children with QueryClientProvider
 */

'use client'

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

/**
 * QueryProvider — wraps children with TanStack QueryClientProvider
 * WHY: All useQuery / useMutation hooks need a QueryClient in context
 * HOW: Creates one QueryClient per component lifetime and provides it
 * @param {{ children: React.ReactNode }} props
 * @returns {React.ReactElement} QueryClientProvider wrapper
 */
export function QueryProvider({ children }: { children: React.ReactNode }) {
  // useState ensures the client is created once and reused across re-renders
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5 * 60 * 1000, // 5 minutes — dashboard data changes infrequently
            retry: 1,                 // retry once on transient network errors
          },
        },
      })
  )

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}
