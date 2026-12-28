/**
 * Glass Input Component
 * 
 * Purpose: Glassmorphic input field with icon support and password show/hide
 * Used in: Login forms, sign-up forms, and other input fields
 * Why: Provides consistent glassmorphic styling with flexible icon positioning
 * 
 * Function Index:
 * - GlassInput: Main component that renders input with optional icons and password toggle
 * 
 * Steps:
 * 1. Accept icon props (left/right icon, icon position)
 * 2. Handle password type with show/hide toggle
 * 3. Use Eye/EyeOff icons automatically for password fields
 * 4. Render icons in appropriate positions
 * 5. Handle controlled value and onChange
 */

'use client'

import React, { useState } from 'react'
import { LucideIcon, Eye, EyeOff } from 'lucide-react'

interface GlassInputProps {
  value: string
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  placeholder: string
  required: boolean
  label: string
  type: string
  theme: string
  size?: 'sm' | 'md'
  labelPosition?: 'top' | 'left'
  /** Optional icon to display on the left side */
  leftIcon?: LucideIcon | null
  /** Optional icon to display on the right side */
  rightIcon?: LucideIcon | null
  /** Icon position (left or right) - only used if leftIcon or rightIcon not specified */
  iconPosition?: 'left' | 'right'
  /** Icon component (used with iconPosition) */
  icon?: LucideIcon
  /** Optional style to add to the input container */
  style?: React.CSSProperties
  /** Whether the input is disabled */
  disabled?: boolean
  /** Optional className to add to the input container */
  className?: string
}

const GlassInput = ({
  value, 
  onChange, 
  placeholder, 
  required, 
  label, 
  type, 
  theme, 
  size = 'md', 
  labelPosition = 'top',
  leftIcon,
  rightIcon,
  iconPosition = 'left',
  icon,
  style,
  disabled = false,
  className
}: GlassInputProps) => {
  ///////////////////////
  // Password show/hide state
  // Why: Allow users to toggle password visibility
  // How: State to track whether password is visible, toggles between 'password' and 'text' type
  const [showPassword, setShowPassword] = useState(false)
  const isPasswordType = type === 'password'
  
  ///////////////////////
  // Determine input type
  // Why: For password fields, toggle between 'password' and 'text' based on showPassword state
  // How: If password type and showPassword is true, use 'text', otherwise use original type
  const inputType = isPasswordType && showPassword ? 'text' : type

  ///////////////////////
  // Determine which icons to show
  // Why: Support left/right icons, and auto-show Eye/EyeOff for password fields
  // How: Priority: leftIcon/rightIcon props > icon with iconPosition > password Eye icons
  const LeftIcon = leftIcon ?? (icon && iconPosition === 'left' ? icon : null)
  const RightIcon = rightIcon === null
    ? null
    : (rightIcon ?? (icon && iconPosition === 'right' ? icon : null) ?? (isPasswordType ? (showPassword ? EyeOff : Eye) : null))

  ///////////////////////
  // Toggle password visibility
  // Why: Allow users to see/hide password text
  // How: Toggles showPassword state when Eye/EyeOff icon is clicked
  const togglePasswordVisibility = () => {
    setShowPassword(!showPassword)
  }

  return (
    // gap-1 and no bottom margin so this lines up with DropdownSelect and ReadOnlyField
    // when they share a grid row. The old `gap-2 mb-2` pushed the input 4px lower than a
    // neighbouring dropdown and added spacing the parent's `space-y-*` already provides.
    <div className={`flex gap-1 ${className} ${labelPosition === 'top' ? 'flex-col items-start' : 'flex-row justify-center items-center'}`}
    style={style}>
      {/* text-xs muted: the shared field-label style. Was text-sm, which made inputs and
          dropdowns disagree wherever they sat side by side. */}
      <label className={`block text-xs
        ${theme === 'light' ? 'text-black/60' : 'text-foreground/60'}`}>
          {label}
      </label>
      
      {/* Input container with icons */}
      <div className="relative w-full">
        {/* Left Icon */}
        {LeftIcon && (
          <div className={`absolute left-3 top-1/2 -translate-y-1/2 text-foreground/50 hover:text-foreground/70 transition-colors`}>
            <LeftIcon className={`${size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'}`} />
          </div>
        )}

        <input
        style={{
          boxShadow: '0 0 10px 0 rgba(0, 0, 0, 0.025)',
        }}
          type={inputType}
          value={value}
          onChange={onChange}
          // h-[46px] matches DropdownSelect's trigger and ReadOnlyField exactly. A fixed
          // height rather than min-height because a native date input measures 2px taller
          // than a text input from identical padding, which showed up as a visibly uneven
          // grid row. Every GlassInput is single-line, so pinning the height is safe.
          className={`w-full h-[46px]
          ${size === 'sm' && 'px-3 py-3 text-sm rounded-sm'}
          ${size === 'md' && 'px-3 py-3 text-sm rounded-sm'}
          ${LeftIcon ? (size === 'sm' ? 'pl-9' : 'pl-10') : ''}
          ${RightIcon ? (size === 'sm' ? 'pr-9' : 'pr-10') : ''}
          ${theme === 'light' && 'bg-foreground/10 border border-foreground/10 text-foreground placeholder-foreground/30'}
          ${theme === 'dark' && 'bg-transparent dark:bg-[rgba(255,255,255,0.025)] border border-foreground/10 text-foreground placeholder-foreground/30 shadow-sm'}

          focus:outline-none focus:border-tertiary focus:ring-1 focus:ring-tertiary/50 
          transition-all
          ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
          required={required}
          placeholder={placeholder}
          disabled={disabled}
        />

        {/* Right Icon */}
        {RightIcon && (
          <button
            type="button"
            onClick={isPasswordType ? togglePasswordVisibility : undefined}
            className={`absolute right-3 top-1/2 -translate-y-1/2 ${
              'text-foreground/50 hover:text-foreground/70 transition-colors'
            } ${isPasswordType ? 'cursor-pointer' : 'cursor-default'} transition-colors`}
          >
            <RightIcon className={`${size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'}`} />
          </button>
        )}
      </div>
    </div>
  )
}

export default GlassInput
