'use client'
import React, { useLayoutEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useResizableWidth } from '@/hooks/useResizableWidth'

interface HeaderIconConfig {
  icon: React.ComponentType<{ size?: number; className?: string }>
  className?: string
  size?: number
}

/**
 * Semantic weight of a header action, which decides its hover accent.
 *
 * The accent only appears on hover — a header of permanently coloured icons competes with
 * the content. What matters is that the colour is *there* before the click, so a delete is
 * recognisable as destructive without reading the tooltip.
 *
 * - `neutral` — reversible, no consequence (collapse, close). Grey.
 * - `primary` — the constructive action (edit). Blue accent.
 * - `destructive` — irreversible (delete). Red accent.
 */
export type HeaderActionVariant = 'neutral' | 'primary' | 'destructive'

interface HeaderAction {
  icon: React.ComponentType<{ size?: number; className?: string }>
  onClick: () => void
  /** Defaults to `neutral`. */
  variant?: HeaderActionVariant
  className?: string
  size?: number
  ariaLabel?: string
  title?: string
}

/**
 * Hover-only accents. Idle state is deliberately identical across variants so the header
 * reads as one control group.
 *
 * `destructive` uses `--destructive-accent`, not `--destructive` or `--destructive-strong`.
 * Those two are *fill* colours sized for white text on top; here the red is the icon itself
 * on a lightly tinted surface, which is the opposite direction. In dark mode plain
 * `--destructive` is `rgb(127,29,29)` and reaches only ~2:1 against the near-black panel —
 * the hover would read as the icon disappearing. `--destructive-accent` is 6.0:1 there.
 */
const HEADER_ACTION_VARIANTS: Record<HeaderActionVariant, string> = {
  neutral:
    'text-muted-foreground hover:text-foreground hover:bg-foreground/10',
  primary:
    'text-muted-foreground hover:text-tertiary hover:bg-tertiary/10 dark:hover:bg-tertiary/15',
  destructive:
    'text-muted-foreground hover:text-destructive-accent hover:bg-destructive-accent/10 dark:hover:bg-destructive-accent/15',
}

interface RightSliderProps {
  isOpen: boolean
  onClose: () => void
  header?: string | React.ReactNode
  subHeader?: string | React.ReactNode
  headerIcon?: HeaderIconConfig
  headerActions?: HeaderAction[]
  children?: React.ReactNode
  className?: string
  headerClassName?: string
  width?: string
  zIndex?: number
  closeOnOverlayClick?: boolean
  expandToFullScreen?: boolean
}

/**
 * Right Slider Panel Component
 * 
 * Purpose: A controlled panel component that slides in from the right
 * Used in: Pages requiring a side panel for additional content
 * Why: Provides consistent panel UI with header and close button
 * 
 * Features:
 * - Controlled open/close state from parent
 * - Header with close button built-in
 * - Overlay backdrop
 * - Smooth slide-in animation from right
 */
const RightSlider: React.FC<RightSliderProps> = ({ 
  isOpen,
  onClose,
  header,
  subHeader,
  headerIcon,
  headerActions,
  children,
  className = '',
  headerClassName = '',
  width: widthProp = 'w-screen lg:w-[400px]',
  zIndex = 101,
  closeOnOverlayClick = false,
  expandToFullScreen = false
}) => {
  const { width, isResizing, panelRef, handleMouseDown } = useResizableWidth({
    defaultWidth: '30vw',
    minWidth: 400,
    maxWidth: undefined, // Will be calculated as 90vw in the hook
  })

  /** Resizable pixel width only applies at md+; below md the panel is full viewport (w-screen). */
  const [isMdUp, setIsMdUp] = useState(false)
  useLayoutEffect(() => {
    const mql = window.matchMedia('(min-width: 768px)')
    const sync = () => setIsMdUp(mql.matches)
    sync()
    mql.addEventListener('change', sync)
    return () => mql.removeEventListener('change', sync)
  }, [])

  /**
   * `maxWidth: 100dvw` on every branch is the backstop: `useResizableWidth` re-clamps on
   * window resize, but a stored pixel width would otherwise paint off-screen for the frame
   * before that runs. The full-screen branch also used a snapshot of `window.innerWidth`
   * taken at render, which went stale the moment the window changed size — `100dvw` tracks
   * the viewport instead.
   */
  const panelWidthStyle: React.CSSProperties =
    expandToFullScreen
      ? { width: '100dvw', maxWidth: '100dvw' }
      : isMdUp
        ? { width: `${width}px`, maxWidth: '100dvw' }
        : { width: '100vw', maxWidth: '100dvw' }

  ///////////////////////
  // Handle overlay click to close
  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  return (
    <>
      {/* Overlay Backdrop */}
      {isOpen && (
        <div
          className="fixed top-0 left-0 h-full backdrop-blur-[2px] transition-opacity duration-300 z-40"
          style={{ zIndex: zIndex - 1, width: closeOnOverlayClick ? '100vw' : 'auto' }}
          onClick={handleOverlayClick}
          aria-hidden="true"
        />
      )}

      {/* Right Slider Panel */}
      <div
        ref={panelRef}
        className={`fixed top-1/2 -translate-y-1/2 right-0 h-full border-l border-border transform transition-all duration-500 ease-in-out flex flex-col ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        } ${isResizing ? 'transition-none' : ''} ${className}`}
        style={{
          zIndex,
          ...panelWidthStyle,
          boxShadow: '0 0 20px 0 hsl(var(--foreground) / 0.01)',
        }}
      >
        {/* Resize handle: desktop only (hook width is disabled below md → full-width panel) */}
        {!expandToFullScreen && isMdUp && (
          <div
            onMouseDown={handleMouseDown}
            className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/50 transition-colors z-20"
            style={{
              cursor: isResizing ? 'col-resize' : 'col-resize',
            }}
          />
        )}
        {/*
          Header with Close Button - Fixed at top.

          Compact by design: the eyebrow is a small uppercase label and the subject sits on
          one tight line beneath it, so the header costs ~52px instead of ~68px and the
          content starts higher up the panel.
        */}
        {header && (
          <div className={`pr-10 sticky top-0 z-10 flex items-center justify-between px-4 py-2 border-b border-border flex-shrink-0 bg-primary ${headerClassName}`}>

            <div className='absolute inset-0 bg-background/70 backdrop-blur-sm z-[0]'></div>
            <div className="flex-1 z-[2] flex items-center gap-2">

              <div className="flex-1 min-w-0">
                {typeof header === 'string' ? (
                  <h2 className="text-[11px] font-medium uppercase tracking-wider text-foreground/50 flex items-center gap-1.5">

                    {headerIcon && (
                      <div className="flex-shrink-0">
                        <headerIcon.icon
                          size={headerIcon.size || 14}
                          className={headerIcon.className || 'text-foreground/50'}
                        />
                      </div>
                    )}

                    {header}
                    </h2>
                ) : (
                  header
                )}
                {subHeader && (
                  typeof subHeader === 'string' ? (
                    <p className="text-base font-semibold leading-tight text-foreground truncate">{subHeader}</p>
                  ) : (
                    subHeader
                  )
                )}
              </div>
            </div>
            
            {/* Header Actions */}
            {headerActions && headerActions.length > 0 && (
              <div className="z-[1] flex items-center gap-1 mr-1">
                {headerActions.map((action, index) => {
                  const ActionIcon = action.icon
                  return (
                    <button
                      key={index}
                      onClick={action.onClick}
                      className={`transition-colors duration-200 p-1.5 rounded-md ${
                        HEADER_ACTION_VARIANTS[action.variant ?? 'neutral']
                      } ${action.className || ''}`}
                      aria-label={action.ariaLabel || 'Action'}
                      title={action.title || 'Action'}
                    >
                      <ActionIcon size={action.size || 16} />
                    </button>
                  )
                })}
              </div>
            )}

            {/* Centred rather than pinned to the corner, so it stays aligned with the
                action buttons now that the header is shorter. Neutral by design: closing a
                panel discards nothing, so it should not read as a warning. */}
            <button
              onClick={onClose}
              className={`z-[3] absolute top-1/2 -translate-y-1/2 right-2 transition-colors duration-200 p-1.5 rounded-md ${HEADER_ACTION_VARIANTS.neutral}`}
              aria-label="Close panel"
            >
              <X size={18} />
            </button>
          </div>
        )}

        {/* Content Area - Scrollable */}
        <div className="flex-1 overflow-y-auto min-h-0 backdrop-blur-sm bg-background">
          {children}
        </div>
      </div>
    </>
  )
}

export default RightSlider
