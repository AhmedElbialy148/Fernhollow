/**
 * Primary Button Component
 *
 * The app's single button primitive. Callers pick a {@link ButtonVariant}; the variant
 * supplies background, text colour and border from the theme tokens, so a button is legible
 * in both light and dark mode without the call site knowing anything about colour.
 *
 * **Why variants exist.** This component previously shipped *no* default colours — it
 * applied only whatever `buttonClassName` a caller happened to pass. Callers that passed
 * none rendered as unstyled text with no background or border (the Reallocate button was
 * one of several), and the ones that did pass classes each invented their own palette, so
 * "secondary" looked different on every screen. `variant` is now the design language and
 * `buttonClassName` is the escape hatch.
 *
 * **Override precedence.** Tailwind utilities of equal specificity resolve by stylesheet
 * order, not by the order they appear in the class attribute, so appending an override
 * after the variant classes would not reliably win. Instead the variant *omits* any
 * property `buttonClassName` already supplies — see {@link mergeVariantClasses}.
 */

'use client'

import React from 'react'
import { LucideIcon } from 'lucide-react'

/**
 * Visual weight of a button.
 *
 * - `primary` — the main action in a view. Solid accent fill.
 * - `secondary` — an alternative or dismissive action (Cancel, Close). Filled surface with
 *   a visible border, so it reads as a control rather than as plain text.
 * - `danger` — destructive and irreversible (Delete, Remove).
 * - `ghost` — low-emphasis, for dense toolbars where a filled button would be noise.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'

/**
 * Token-driven styling per variant. Every one states bg, text and border explicitly.
 *
 * Contrast was measured against WCAG AA for normal text (4.5:1), since button labels render
 * at 12–14px. That ruled out the obvious choice for `primary`: the `tertiary` accent
 * (`223 37% 60%`) under white text only reaches **3.3:1**. `primary` (`218 7% 30%`) reaches
 * **8.6:1** in light mode and 5.8:1 in dark, so the accent stays for badges and highlights
 * while buttons use the darker token.
 */
const VARIANT_CLASSES: Record<ButtonVariant, { bg: string; text: string; border: string }> = {
  primary: {
    bg: 'bg-primary hover:bg-primary/90',
    text: 'text-primary-foreground',
    border: 'border border-primary',
  },
  secondary: {
    bg: 'bg-muted hover:bg-muted/70',
    text: 'text-foreground',
    border: 'border border-foreground/20',
  },
  danger: {
    // `destructive` itself is only ~3.8:1 under white; `destructive-strong` is a darker
    // fill added for exactly this purpose. Plain `destructive` stays as-is for error text.
    bg: 'bg-destructive-strong hover:bg-destructive-strong/90',
    text: 'text-destructive-foreground',
    border: 'border border-destructive-strong',
  },
  ghost: {
    bg: 'bg-transparent hover:bg-foreground/10',
    text: 'text-foreground',
    border: 'border border-transparent',
  },
}

/**
 * Builds the variant class string, dropping any property the caller already controls.
 *
 * Without this a caller's `bg-background` and the variant's `bg-tertiary` would both be
 * emitted and the winner would depend on Tailwind's output order.
 */
function mergeVariantClasses(variant: ButtonVariant, buttonClassName: string): string {
  const v = VARIANT_CLASSES[variant]
  const parts: string[] = []
  if (!/(^|\s)(bg-|bg\[)/.test(buttonClassName)) parts.push(v.bg)
  if (!/(^|\s)text-(?!xs|sm|base|lg|xl|\dxl|left|right|center)/.test(buttonClassName)) parts.push(v.text)
  if (!/(^|\s)border/.test(buttonClassName)) parts.push(v.border)
  return parts.join(' ')
}

/**
 * Primary button props interface
 * @interface PrimaryButtonProps
 */
interface PrimaryButtonProps {
  children: React.ReactNode
  onClick?: () => void
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  isLoading?: boolean
  loadingText?: string
  className?: string
  /**
   * Escape hatch for one-off styling. Any of background / text colour / border it supplies
   * replaces the variant's equivalent; anything it leaves out still comes from the variant.
   * Prefer `variant` — this exists for genuinely bespoke buttons.
   */
  buttonClassName?: string
  /** Visual weight. Defaults to `primary`, so a button is never invisible by omission. */
  variant?: ButtonVariant
  size?: 'default' | 'sm'
  icon?: LucideIcon
  iconPosition?: 'left' | 'right'
  title?: string
}

/**
 * Primary button component
 * @param {PrimaryButtonProps} props - Component props
 * @returns {JSX.Element} Primary button
 */
export default function PrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  isLoading = false,
  loadingText = 'Loading...',
  className = '',
  buttonClassName = '',
  variant = 'primary',
  size = 'default',
  icon: Icon,
  iconPosition = 'right',
  title = ''
}: PrimaryButtonProps) {
  ///////////////////////
  // Determine if button should be disabled
  const isDisabled = disabled || isLoading

  ///////////////////////
  // Handle button click
  const handleClick = () => {
    if (!isDisabled && onClick) {
      onClick()
    }
  }

  ///////////////////////
  // Size configuration
  const sizeConfig = {
    default: {
      padding: 'py-2 px-4',
      iconSize: 'w-4 h-4 sm:w-5 sm:h-5',
      textSize: 'text-sm'
    },
    sm: {
      padding: 'py-2 px-3',
      iconSize: 'w-3 h-3 sm:w-4 sm:h-4',
      textSize: 'text-xs'
    }
  }

  const currentSize = sizeConfig[size]
  const variantClasses = mergeVariantClasses(variant, buttonClassName)

  return (
    <div className={`relative ${className}`}>
      {/*
        Opaque plate behind the button so translucent fills and page content underneath
        (cards, charts, table rows) do not show through. Previously this read
        `var(--color-background)`, which is not a defined token — only `--color-primary`
        is — so it resolved to nothing and blocked nothing.
      */}
      <div
        className="absolute inset-0 rounded-md"
        style={{ backgroundColor: 'hsl(var(--background))' }}
      />

      {/* Button with color and opacity */}
      <button
        type={type}
        onClick={handleClick}
        disabled={isDisabled}
        className={`relative w-full ${currentSize.padding} rounded-md cursor-pointer font-medium transition-colors duration-200 flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background ${
          Icon ? 'justify-between' : 'justify-center'
        } ${variantClasses} ${
          isDisabled
            ? 'opacity-50 cursor-not-allowed'
            : 'opacity-100'
        } ${buttonClassName}`}
        title={title}
      >
        {isLoading ? (
          loadingText
        ) : (
          <>
            {/* Content with icon positioning */}
            <div className="flex items-center gap-2">
              {Icon && iconPosition === 'left' && <Icon className={currentSize.iconSize} />}
              <span className={currentSize.textSize}>{children}</span>
            </div>
            {Icon && iconPosition === 'right' && <Icon className={`${currentSize.iconSize} ml-2`} />}
          </>
        )}
      </button>
    </div>
  )
} 