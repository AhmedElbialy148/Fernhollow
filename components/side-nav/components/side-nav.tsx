/**
 * Sidebar Header Component
 * 
 * Purpose: Configurable vertical sidebar navigation
 * Used in: Pages that need sidebar navigation
 * Why: Follows SRP - renders navigation based on config, delegates to NavLink/ExpandableGroup
 * 
 * Implementation Steps:
 * 1. Accept navigation config as prop
 * 2. Map over config items
 * 3. Render NavLink for non-expandable items
 * 4. Render ExpandableGroup for expandable items
 * 5. Handle sidebar collapse state
 */

'use client'

import React, { useState, useMemo, useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { ChevronLeft, X } from 'lucide-react'
import { User } from '@/lib/types'
import NavLink from './nav-link'
import ExpandableGroup from './expandable-group'
import SidebarUserArea from './sidebar-user-area'
import SidebarLogo from './sidebar-logo'
import LogoIconPair from './logo-icon-pair'
import { sidebarConfig as config, independentButtonConfig } from '../config'
import { useSidebar } from '../contexts/sidebar-context'
import { useAppSelector } from '@/lib/store/hooks'
import type { NavItemConfig } from '../types'
import type { ModulePermissions } from '@/lib/types'

/** Keep only items the user can view; hide expandable groups whose children are all hidden. */
function filterNavByPermissions(items: NavItemConfig[], perms: ModulePermissions): NavItemConfig[] {
  return items.reduce<NavItemConfig[]>((acc, item) => {
    if (item.independent || item.href?.startsWith('http')) {
      acc.push(item)
      return acc
    }

    if (item.expandable && item.children) {
      const visibleChildren = item.children.filter(
        (child) => !child.moduleKey || perms[child.moduleKey]?.can_view,
      )
      if (visibleChildren.length > 0) {
        acc.push({ ...item, children: visibleChildren })
      }
      return acc
    }

    if (!item.moduleKey || perms[item.moduleKey]?.can_view) {
      acc.push(item)
    }
    return acc
  }, [])
}

interface SidebarHeaderProps {
  user: User
  isScrollable?: boolean
}

export default function SidebarHeader({ user, isScrollable = false }: SidebarHeaderProps) {
  const pathname = usePathname()
  const { isSidebarOpen, setIsSidebarOpen } = useSidebar()
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [expandAllSignal, setExpandAllSignal] = useState(0)
  const [collapseAllSignal, setCollapseAllSignal] = useState(0)

  const permissions = useAppSelector((state) => state.user.permissions)
  const isUserLoading = useAppSelector((state) => state.user.isLoading)

  const style = config.style || 'light'

  const navItems = useMemo(
    () => filterNavByPermissions(config.items, permissions),
    [permissions],
  )

  // Handle Expand All and Collapse All
  const hasExpandableGroups = useMemo(
    () => navItems.some((item) => Boolean(item.expandable && item.children?.length)),
    [navItems]
  )

  const bumpExpandAll = useCallback(() => {
    setExpandAllSignal((n) => n + 1)
  }, [])

  const bumpCollapseAll = useCallback(() => {
    setCollapseAllSignal((n) => n + 1)
  }, [])

  const toggleCollapse = () => {
    setIsCollapsed(!isCollapsed)
  }

  // Helper function to get the last part of a URL path
  const getLastPathSegment = (path: string): string => {
    const segments = path.split('/').filter(Boolean)
    return segments[segments.length - 1] || ''
  }

  // Check if a nav item is active based on last path segment
  const isItemActive = (item: { href: string; children?: { href: string }[] }) => {
    const pathnameLastSegment = getLastPathSegment(pathname)
    const itemLastSegment = getLastPathSegment(item.href)
    
    if (pathnameLastSegment === itemLastSegment && pathnameLastSegment !== '') return true
    if (item.children) {
      return item.children.some(child => {
        const childLastSegment = getLastPathSegment(child.href)
        return pathnameLastSegment === childLastSegment && pathnameLastSegment !== ''
      })
    }
    return false
  }

  return (
    <div className={`fixed ${style === 'dark' ? '' : 'p-2'} min-h-screen sm:fixed md:relative z-[100] transition-all duration-300 ease-in-out ${
      isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      ${isScrollable ? 'h-screen' : 'h-screen'}
    `}>


      <div className={`relative flex flex-col transition-all duration-300 ease-in-out 
      ${isCollapsed ? 'md:w-12' : 'w-[calc(100vw-16px)] md:w-[210px]'} 
      ${style === 'dark' ? 'bg-[#0f0a2b]' : 'bg-background/90 md:bg-background/20 backdrop-blur-lg border border-tertiary/10 rounded-lg'}
      ${isScrollable ? 'h-[calc(100vh-16px)] lg:h-full max-h-screen ' : 'h-[calc(100vh-16px)] lg:h-full max-h-screen min-h-[700px] '}
      }`}
      style={{
        boxShadow: '0 0 10px 0 rgba(0, 0, 0, 0.01)'
      }}
      >

        {/* Gradient for dark mode */}
        <div className='hidden dark:block h-[50%] w-full absolute top-0 left-0 rounded-lg z-[-1]'
        style={{
          background: 'linear-gradient(to bottom, rgba(150, 166, 207, 0.1), transparent)'
          }}/>

        {/* Close Button - Mobile Only */}
        <div className="md:hidden absolute top-4 right-4 z-10">
          <button
            onClick={() => setIsSidebarOpen(false)}
            className={`${
              style === 'dark' 
                ? 'bg-primary/20 border border-primary/30 text-white' 
                : 'bg-background border border-border text-foreground hover:bg-foreground/5'
            } w-8 h-8 rounded-full flex items-center justify-center transition-colors duration-200 shadow-sm`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/*
          Collapse toggle, anchored to the top beside the logo. It used to sit at the
          bottom nested inside the user area, which put the control furthest from the
          navigation it affects. `-right-3` keeps it straddling the panel edge; the parent
          has `rounded-lg` but no `overflow-hidden`, so it still shows.
        */}
        <button
          onClick={toggleCollapse}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`hidden md:flex absolute -right-3 top-6 z-20 w-6 h-6 rounded-full items-center justify-center shadow-sm transition-colors duration-200 ${
            style === 'dark'
              ? 'bg-primary border border-primary'
              : 'bg-primary border border-primary hover:bg-primary/90'
          }`}
        >
          <ChevronLeft className={`w-4 h-4 text-primary-foreground transition-transform duration-300 ${
            isCollapsed ? 'rotate-180' : ''
          }`} />
        </button>

        {/* Logo Section */}
        {config.logo && (
          <SidebarLogo
            logo={config.logo}
            logoText={config.logoText}
            isCollapsed={isCollapsed}
          />
        )}

        {!isCollapsed && hasExpandableGroups && (
          <div
            className={`flex shrink-0 items-center justify-end gap-2 border-b border-tertiary/10 px-3 py-2 ${
              style === 'dark' ? 'border-white/10' : ''
            }`}
          >
            <button
              type="button"
              onClick={bumpExpandAll}
              className={`text-xs text-foreground/70 transition-colors hover:text-foreground ${
                style === 'dark' ? 'hover:text-white' : ''
              }`}
            >
              Expand all
            </button>
            <span className="text-foreground/30" aria-hidden>
              ·
            </span>
            <button
              type="button"
              onClick={bumpCollapseAll}
              className={`text-xs text-foreground/70 transition-colors hover:text-foreground ${
                style === 'dark' ? 'hover:text-white' : ''
              }`}
            >
              Collapse all
            </button>
          </div>
        )}

        {/* Navigation Links - Rendered from config */}
        <nav className={`flex-1 space-y-1 ${isCollapsed ? 'px-0 py-2' : 'px-1 py-1'} 
        ${isScrollable ? 'overflow-y-auto overflow-x-hidden' : ''}
        ${isCollapsed ? '' : 'overflow-y-auto'}
        `}>
          {isUserLoading ? (
            <div
              className={`flex flex-col gap-1.5 py-1 ${isCollapsed ? 'px-0' : 'px-0'}`}
              role="status"
              aria-live="polite"
              aria-label="Loading navigation"
            >
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className={`flex items-center gap-3 rounded-lg py-1.5 ${
                    isCollapsed ? 'justify-center' : ''
                  }`}
                >
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-foreground/10 shimmer" />
                  {!isCollapsed && (
                    <div className="flex min-w-0 flex-1 flex-col gap-2 pr-1">
                      <div
                        className="h-3 max-w-full rounded-md bg-foreground/10 shimmer"
                        style={{ width: `${72 - (i % 4) * 6}%` }}
                      />
                      <div className="h-2 w-[40%] rounded-md bg-foreground/10 shimmer" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            navItems.map((item) => {
            const isActive = isItemActive(item)
            
            // Render LogoIconPair as clickable component for independent items
            // Why: Provides a clickable component using LogoIconPair for special navigation items
            // How: Uses item's independentConfig if provided, otherwise falls back to global independentButtonConfig
            if (item.independent) {
              // Use per-item config if provided, otherwise use global config
              const config = item.independentConfig || independentButtonConfig
              const itemLastSegment = getLastPathSegment(item.href)
              const pathnameLastSegment = getLastPathSegment(pathname)
              const isActiveIndependent = pathnameLastSegment === itemLastSegment && pathnameLastSegment !== ''
              
              return (
                <LogoIconPair
                  key={item.href}
                  icon1={config.icon1}
                  icon2={config.icon2}
                  backgroundColor={config.container.backgroundColor}
                  borderColor={config.container.borderColor}
                  borderRadius={config.container.borderRadius}
                  padding={config.container.padding}
                  gap={config.container.gap}
                  href={item.href}
                  isActive={isActiveIndependent}
                  style={style}
                  isCollapsed={isCollapsed}
                  styling={config.styling}
                  subtext={config.subtext}
                />
              )
            }
            
            // Render ExpandableGroup for expandable items
            if (item.expandable && item.children) {
              return (
                <ExpandableGroup
                  key={item.href}
                  item={item}
                  isActive={isActive}
                  isCollapsed={isCollapsed}
                  style={style}
                  pathname={pathname}
                  expandAllSignal={expandAllSignal}
                  collapseAllSignal={collapseAllSignal}
                />
              )
            }
            
            // Render NavLink for regular items
            const pathnameLastSegment = getLastPathSegment(pathname)
            const itemLastSegment = getLastPathSegment(item.href)
            const isActiveLink = pathnameLastSegment === itemLastSegment && pathnameLastSegment !== ''
            
            return (
              <NavLink
                key={item.href}
                href={item.href}
                text={item.text}
                subtext={item.subtext}
                icon={item.icon}
                imageUrl={item.imageUrl}
                isActive={isActiveLink}
                color={item.color}
                size={item.size}
                isCollapsed={isCollapsed}
                style={style}
              />
            )
          })
          )}
        </nav>



        {/* User Area */}
        <div className='relative'>
        <SidebarUserArea isCollapsed={isCollapsed} style={style} user={user} />

        </div>
      </div>
    </div>
  )
}
