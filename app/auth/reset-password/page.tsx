"use client"

import React, { useEffect, useMemo, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, Check, AlertCircle } from 'lucide-react'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import BlurGrid from '@/features/login/components/blur-grid'
import '@/features/login/styles/main-background.css'

function ResetPasswordFallback() {
  return (
    <div className="flex h-screen w-full items-center justify-start bg-background flex-row">
      <div className="absolute inset-0 main-background opacity-80 dark:opacity-40 block z-0" />
      <div className="absolute inset-0 z-[1]">
        <BlurGrid />
      </div>
      <div className="w-full lg:w-[50%] h-full flex flex-col items-center justify-center z-[10] relative">
        <div className="w-[340px] flex flex-col items-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-tertiary mx-auto mb-4" />
          <p className="text-foreground/80 text-sm">Loading...</p>
        </div>
      </div>
    </div>
  )
}

function ResetPasswordContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = useMemo(() => searchParams?.get('token') ?? '', [searchParams])

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [isValidating, setIsValidating] = useState(true)
  const [tokenValid, setTokenValid] = useState(false)

  // Validate token on mount
  useEffect(() => {
    if (!token) {
      setError('Invalid or missing reset link. Please request a new password reset.')
      setIsValidating(false)
      return
    }
    let cancelled = false
    const validate = async () => {
      try {
        const res = await fetch('/api/auth/reset-password/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token })
        })
        const data = await res.json()
        if (cancelled) return
        if (res.ok && data.success) {
          setTokenValid(true)
          setError('')
        } else {
          setTokenValid(false)
          setError(data.message || 'This reset link is invalid or has expired.')
        }
      } catch {
        if (!cancelled) {
          setTokenValid(false)
          setError('Could not verify reset link. Please try again.')
        }
      } finally {
        if (!cancelled) setIsValidating(false)
      }
    }
    validate()
    return () => { cancelled = true }
  }, [token])

  const handlePasswordChange = (value: string) => {
    setPassword(value)
    setError('')
  }
  const handleConfirmPasswordChange = (value: string) => {
    setConfirmPassword(value)
    setError('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) {
      setError('Invalid or missing reset token')
      return
    }
    if (!password.trim()) {
      setError('Password is required')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match')
      return
    }
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password.trim(), token })
      })
      const data = await res.json()
      if (res.ok && data.success) {
        setSuccess(true)
        setPassword('')
        setConfirmPassword('')
        setTimeout(() => router.push('/'), 2000)
      } else {
        setError(data.message || data.error || 'Failed to reset password')
      }
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  const isFormComplete = password.trim() && confirmPassword.trim()
  const passwordsMatch = password === confirmPassword
  const isPasswordValid = password.length >= 8

  if (isValidating) {
    return (
      <div className="flex h-screen w-full items-center justify-start bg-background flex-row">
        <div className="absolute inset-0 main-background opacity-80 dark:opacity-40 block z-0" />
        <div className="absolute inset-0 z-[1]">
          <BlurGrid />
        </div>
        <div className="w-full lg:w-[50%] h-full flex flex-col items-center justify-center z-[10] relative">
          <div className="w-[340px] flex flex-col items-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-tertiary mx-auto mb-4" />
            <p className="text-foreground/80 text-sm">Verifying reset link...</p>
          </div>
        </div>
      </div>
    )
  }

  if (!tokenValid) {
    return (
      <div className="flex h-screen w-full items-center justify-start bg-background flex-row">
        <div className="absolute inset-0 main-background opacity-80 dark:opacity-40 block z-0" />
        <div className="absolute inset-0 z-[1]">
          <BlurGrid />
        </div>
        <div className="w-full lg:w-[50%] h-full flex flex-col items-center justify-center z-[10] relative">
          <div className="w-[340px] flex flex-col items-center text-center">
            <div className="mx-auto mb-8">
              <Image src="/images/fernhollow-logo-full.png" alt="Logo" width={200} height={100} />
            </div>
            <div className="flex items-center justify-center w-16 h-16 rounded-full mb-4 bg-destructive/20 mx-auto">
              <AlertCircle className="w-8 h-8 text-destructive" />
            </div>
            <h1 className="text-2xl font-bold text-foreground mb-2">Invalid reset link</h1>
            <p className="text-sm text-foreground/80 mb-6">
              {error || 'This password reset link is invalid or has expired.'}
            </p>
            <Link
              href="/forgot-password"
              className="text-sm text-foreground/70 hover:text-foreground font-medium transition-colors"
            >
              Request new reset link
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (success) {
    return (
      <div className="flex h-screen w-full items-center justify-start bg-background flex-row">
        <div className="absolute inset-0 main-background opacity-80 dark:opacity-40 block z-0" />
        <div className="absolute inset-0 z-[1]">
          <BlurGrid />
        </div>
        <div className="w-full lg:w-[50%] h-full flex flex-col items-center justify-center z-[10] relative">
          <div className="w-[340px] flex flex-col items-center text-center">
            <div className="mx-auto mb-8">
              <Image src="/images/fernhollow-logo-full.png" alt="Logo" width={200} height={100} />
            </div>
            <div className="flex items-center justify-center w-16 h-16 rounded-full mb-4 bg-tertiary/20">
              <Check className="w-8 h-8 text-tertiary" />
            </div>
            <h1 className="text-2xl font-bold text-foreground mb-2">Password updated</h1>
            <p className="text-sm text-foreground/80 max-w-[300px] mb-6">
              Your password has been reset. Redirecting to sign in...
            </p>
            <Link href="/" className="text-sm text-foreground/70 hover:text-foreground font-medium transition-colors">
              Continue to sign in
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-screen w-full items-center justify-start bg-background flex-row">
      <div className="absolute inset-0 main-background opacity-80 dark:opacity-40 block z-0" />
      <div className="absolute inset-0 z-[1]">
        <BlurGrid />
      </div>
      <div className="w-full lg:w-[50%] h-full flex flex-col items-center justify-center z-[10] relative">
        <form onSubmit={handleSubmit} className="w-[340px] flex flex-col items-center justify-center">
          <div className="mx-auto mb-8">
            <Image src="/images/fernhollow-logo-full.png" alt="Logo" width={200} height={100} />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2 text-center">Reset your password</h1>
          <p className="text-sm text-foreground/80 max-w-[300px] text-center mb-6">
            Enter your new password below.
          </p>
          <div className="w-full flex flex-col gap-4">
            <GlassInput
              label="New password"
              type="password"
              placeholder="New password"
              required
              value={password}
              onChange={(e) => handlePasswordChange(e.target.value)}
              theme="dark"
              size="md"
              labelPosition="top"
              disabled={isLoading}
            />
            <GlassInput
              label="Confirm password"
              type="password"
              placeholder="Confirm new password"
              required
              value={confirmPassword}
              onChange={(e) => handleConfirmPasswordChange(e.target.value)}
              theme="dark"
              size="md"
              labelPosition="top"
              disabled={isLoading}
            />
            <div className="text-xs text-foreground/70 space-y-1">
              <p>Password must be at least 8 characters.</p>
              {password && confirmPassword && !passwordsMatch && (
                <p className="text-red-400 dark:text-red-500">Passwords do not match.</p>
              )}
            </div>
            {error && (
              <div className="text-sm text-center text-red-400 dark:text-red-500">
                {error}
              </div>
            )}
            <PrimaryButton
              type="submit"
              disabled={!isFormComplete || !passwordsMatch || !isPasswordValid || isLoading}
              isLoading={isLoading}
              loadingText="Updating..."
              variant="primary"
              size="default"
            >
              Update password
            </PrimaryButton>
          </div>
          <div className="flex justify-center mt-4">
            <button
              type="button"
              onClick={() => router.push('/')}
              className="text-xs text-foreground/70 hover:text-foreground transition-colors inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3 h-3" />
              Back to sign in
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordFallback />}>
      <ResetPasswordContent />
    </Suspense>
  )
}
