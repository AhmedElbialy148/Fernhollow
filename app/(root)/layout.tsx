'use client'

import SidebarHeader from '@/components/side-nav/components/side-nav'
import { SidebarProvider, useSidebar } from '@/components/side-nav/contexts/sidebar-context'
import { User } from '@/lib/types'
import React, { useCallback, useEffect, useState } from 'react'
import { useAppSelector } from '@/lib/store/hooks'
import Assistant from '@/features/assistant'
import '@/features/login/styles/main-background.css'

// Inner component that can use the sidebar hook
function LayoutContent({ children, user }: { children: React.ReactNode; user: User }) {
  const { setIsSidebarOpen } = useSidebar()
  /** Pages load their own data when they mount, so a new key makes the open page load it again. */
  const [dataVersion, setDataVersion] = useState(0)
  const reloadPageData = useCallback(() => setDataVersion((version) => version + 1), [])

  useEffect(() => {
    // Set sidebar state based on window size after hydration
    const setInitialState = () => {
      setIsSidebarOpen(window.innerWidth > 768)
    }
    setInitialState()
    
    // Optional: handle window resize
    const handleResize = () => {
      if (window.innerWidth > 768) {
        setIsSidebarOpen(true)
      }
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [setIsSidebarOpen])

  return (
    <div className='relative flex flex-row w-full min-w-0 h-screen overflow-hidden print:block print:h-auto print:overflow-visible'>

        {/* <div className='absolute inset-0 login-background-light dark:hidden z-0 left-[30%] blur-3xl opacity-40 lg:opacity-70'></div> */}
        <div
          aria-hidden
          className='pointer-events-none absolute inset-0 z-0 block main-background opacity-25 dark:opacity-15 print:hidden'
        />
        
      {/* Affects right side width on expand/collapse */}
        <aside className='h-full flex-shrink-0 print:hidden'>
          <SidebarHeader user={user} />
        </aside>

      {/* Main content
      Header always visible, the main content is scrollable */}
      <main className='relative flex min-w-0 flex-1 overflow-hidden print:block print:overflow-visible'>
        <React.Fragment key={dataVersion}>{children}</React.Fragment>
      </main>

      <Assistant onDataChanged={reloadPageData} />
    </div>
  )
}

export default function layout({ children }: { children: React.ReactNode }) {
    // Get user from Redux store
    const user = useAppSelector((state) => state.user.user)
      // Get default sidebar open state safely
    const [defaultOpen, setDefaultOpen] = useState(true)

    useEffect(() => {
      // Set default open state on client side
      setDefaultOpen(window.innerWidth > 768)
    }, [])
    
    // Fallback user if not authenticated (should not happen in protected routes)
    // Using static date to avoid SSR issues with new Date()
    const fallbackUser: User = {
        id: '',
        email: null,
        name: null,
        created_at: '1970-01-01T00:00:00.000Z',
        updated_at: '1970-01-01T00:00:00.000Z',
    }
    
    const displayUser: User = user || fallbackUser

  return (
    <SidebarProvider defaultOpen={false}>
      <LayoutContent user={displayUser}>
        {children}
      </LayoutContent>
    </SidebarProvider>
  )
}