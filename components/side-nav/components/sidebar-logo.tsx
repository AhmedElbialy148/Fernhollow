/**
 * Sidebar Logo Component
 * 
 * Purpose: Isolated logo section with GSAP animation for logoText
 * Used in: components/side-nav/components/side-nav.tsx
 * Why: Separates logo logic and provides smooth width animation for logoText
 * 
 * Function Index:
 * - SidebarLogo: Main component that renders logo and animated logoText
 * 
 * Steps:
 * 1. Render main logo icon (always visible)
 * 2. Render logoText image at fixed width 100 inside wrapper div
 * 3. Animate wrapper div width from 100px to 0px when collapsed
 * 4. Animate wrapper div width from 0px to 100px when expanded
 * 5. Use overflow-hidden on wrapper to clip image during animation
 */

'use client'

import React, { useRef, useEffect } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { gsap } from 'gsap'

interface SidebarLogoProps {
  logo: {
    src: string
    alt: string
    href: string
  }
  logoText?: {
    src: string
    alt: string
  }
  isCollapsed: boolean
}

/**
 * Wordmark size. Sized to fit the expanded sidebar (210px, minus the icon and padding);
 * it was 200x75 when the sidebar was 300px wide and overflowed the panel after the
 * narrowing. Keep the 8:3 ratio when changing.
 */
const LOGO_TEXT_WIDTH = 120
const LOGO_TEXT_HEIGHT = 45

export default function SidebarLogo({ logo, logoText, isCollapsed }: SidebarLogoProps) {
  // Ref for the logoText wrapper div to animate its width
  const logoTextWrapperRef = useRef<HTMLDivElement>(null)

  /////////////////////////////////////
  // Animate wrapper div width based on collapse state
  // Why: Provides smooth width transition to reveal/hide logoText
  // How: GSAP animates wrapper width from 100px to 0px (or vice versa), image stays at fixed 100px width
  useEffect(() => {
    if (!logoTextWrapperRef.current || !logoText) return

    // Animate wrapper width: 0px when collapsed, expanded width when expanded
    // Image inside stays at fixed width, overflow-hidden clips it
    gsap.to(logoTextWrapperRef.current, {
      width: isCollapsed ? 0 : LOGO_TEXT_WIDTH,
      duration: 0.3,
      ease: 'power2.inOut',
    })
  }, [isCollapsed, logoText])

  return (
    <Link 
      href={logo.href} 
      className="p-0 pt-4 pb-2 flex items-center justify-center relative dark:brightness-150"
    >
      {/* Main Logo Icon - Always visible */}
      <Image 
        src={logo.src}
        alt={logo.alt}
        width={60}
        height={30}
        className="object-contain transition-all duration-300 flex-shrink-0"
      />
      
      {/* Logo Text - Wrapper div animated with GSAP, image stays at fixed width */}
      {logoText && (
        <div
          ref={logoTextWrapperRef}
          className="overflow-hidden flex-shrink-0"
        >
          <div style={{ width: LOGO_TEXT_WIDTH, height: LOGO_TEXT_HEIGHT }}>
            <Image 
              src={logoText.src}
              alt={logoText.alt}
              width={LOGO_TEXT_WIDTH}
              height={LOGO_TEXT_HEIGHT}
              style={{
                width: `${LOGO_TEXT_WIDTH}px`,
                height: `${LOGO_TEXT_HEIGHT}px`,
                flexShrink: 0,
                display: 'block'
              }}
            />
          </div>
        </div>
      )}
    </Link>
  )
}
