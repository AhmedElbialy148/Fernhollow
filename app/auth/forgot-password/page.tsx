"use client"

import React, { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Mail, ArrowLeft, Check } from 'lucide-react'
import GlassInput from '@/components/design/glass-input'
import PrimaryButton from '@/components/design/primary-button'
import BlurGrid from '@/features/login/components/blur-grid'
import '@/features/login/styles/main-background.css'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError('')
    try {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!emailRegex.test(email.trim())) {
        throw new Error('Please enter a valid email address')
      }
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.toLowerCase().trim() })
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || data.message || 'Failed to send reset link')
      }
      if (data.success) {
        setSuccess(true)
      } else {
        setError(data.message || 'Something went wrong')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reset link')
    } finally {
      setIsLoading(false)
    }
  }

  const isFormComplete = email.trim() !== '' && email.includes('@')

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
            <h1 className="text-2xl font-bold text-foreground mb-2">Check your email</h1>
            <p className="text-sm text-foreground/80 max-w-[300px] mb-4">
              If an account exists for <strong className="text-foreground">{email}</strong>, we&apos;ve sent a password reset link.
            </p>
            <p className="text-xs text-foreground/70 max-w-[300px] mb-6">
              The link will expire in 2 hours and can only be used once.
            </p>
            <Link
              href="/"
              className="text-sm text-foreground/70 hover:text-foreground font-medium transition-colors inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to sign in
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
          <h1 className="text-2xl font-bold text-foreground mb-2 text-center">Forgot password?</h1>
          <p className="text-sm text-foreground/80 max-w-[300px] text-center mb-6">
            Enter your email and we&apos;ll send you a link to reset your password.
          </p>
          <div className="w-full flex flex-col gap-4">
            <GlassInput
              label="Email"
              type="email"
              placeholder="Enter your email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              theme="dark"
              size="md"
              labelPosition="top"
              rightIcon={Mail}
              disabled={isLoading}
            />
            {error && (
              <div className="text-sm text-center text-red-400 dark:text-red-500">
                {error}
              </div>
            )}
            <PrimaryButton
              type="submit"
              disabled={!isFormComplete || isLoading}
              isLoading={isLoading}
              loadingText="Sending..."
              variant="primary"
              size="default"
            >
              Send reset link
            </PrimaryButton>
          </div>
          <div className="flex justify-center mt-4">
            <Link
              href="/"
              className="text-xs text-foreground/70 hover:text-foreground transition-colors inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3 h-3" />
              Back to sign in
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
