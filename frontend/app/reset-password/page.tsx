'use client'
// frontend/app/reset-password/page.tsx
//
// Landing spot for the emailed reset link (/reset-password?token=…). Setting
// the new password also signs the user in: the API returns a fresh session,
// which resetPassword() stores, so we can go straight to the downloader.

import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { Alert, PageLoader, PasswordInput, Spinner, useToast } from '@/components/ui'
import { apiErrorMessage, apiErrorStatus, resetPassword } from '@/lib/api'
import { PASSWORD_MIN, validatePassword, validatePasswordConfirm } from '@/lib/validation'
import { bnError } from '@/lib/serverText'

/**
 * Set `.current` to an element in a submit handler; it gets focus once `busy`
 * is false again (disabled inputs can't take focus while the request runs).
 */
function useFocusWhenIdle(busy: boolean) {
  const target = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (busy || !target.current) return
    target.current.focus()
    target.current = null
  }, [busy])
  return target
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-svh flex-col">
      <Navbar />
      <main id="main" className="container-page flex-1 py-10 sm:py-20">
        <div className="mx-auto w-full max-w-sm">
          <div>
            <Suspense fallback={<PageLoader fullScreen={false} label="Link যাচাই হচ্ছে…" />}>
              <ResetPasswordForm />
            </Suspense>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  )
}

function InvalidLink({ reason }: { reason?: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-white sm:text-[1.75rem]">এই Link-টি কাজ করছে না</h1>
      <p role="alert" className="mt-2 text-[15px] leading-relaxed">
        {reason || 'এই Reset Link-টি ভুল বা মেয়াদোত্তীর্ণ। নতুন Link চেয়ে নিন।'}
      </p>
      <p className="mt-3 text-[15px] leading-relaxed">
        Reset Link 60 মিনিট কার্যকর থাকে এবং একবারই ব্যবহার করা যায়। কয়েকবার চেয়ে থাকলে সবচেয়ে নতুন Email-এর Link-টি ব্যবহার করুন।
      </p>
      <div className="mt-6 grid gap-2.5">
        <Link href="/forgot-password" className="btn-primary w-full">
          নতুন Link চান
        </Link>
        <Link href="/#auth" className="btn-ghost w-full">
          Sign in-এ ফিরে যান
        </Link>
      </div>
    </div>
  )
}

function ResetPasswordForm() {
  const router = useRouter()
  const toast = useToast()
  const params = useSearchParams()
  const token = (params.get('token') ?? '').trim()

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [linkError, setLinkError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<HTMLInputElement>(null)
  const focusAfterRef = useFocusWhenIdle(submitting)

  if (!token) return <InvalidLink reason="এই Reset Link-টি অসম্পূর্ণ। Email থেকে Link-টি আবার খুলুন, অথবা নতুন Link চান।" />
  if (linkError) return <InvalidLink reason={linkError} />

  const passwordCheck = validatePassword(password)
  const confirmCheck = validatePasswordConfirm(password, confirm)
  const passwordError = submitted && !passwordCheck.ok ? bnError(passwordCheck.error) : null
  const confirmError = submitted && passwordCheck.ok && !confirmCheck.ok ? bnError(confirmCheck.error) : null

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setError(null)
    if (!passwordCheck.ok) {
      passwordRef.current?.focus()
      return
    }
    if (!confirmCheck.ok) {
      confirmRef.current?.focus()
      return
    }
    setSubmitting(true)
    try {
      const { user } = await resetPassword(token, password)
      setDone(true)
      toast.success('Password আপডেট হয়েছে', {
        description: user.name ? `আপনি Sign in করেছেন, ${user.name.split(/\s+/)[0]}।` : 'আপনি Sign in করেছেন।',
      })
      router.replace('/download')
    } catch (err) {
      const status = apiErrorStatus(err)
      const message = apiErrorMessage(err, 'Password আপডেট করা যায়নি। আবার চেষ্টা করুন।')
      // 400 with "link" in it = bad/expired/used token; other 400s are password rules.
      if (status === 400 && /link|token|Link/i.test(message)) {
        setLinkError(message)
      } else {
        setError(message)
        focusAfterRef.current = passwordRef.current
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <div role="status">
        <h1 className="text-2xl font-semibold text-white sm:text-[1.75rem]">Password আপডেট হয়েছে</h1>
        <p className="mt-2 text-[15px]">আপনি Sign in করেছেন। Download পেজে নিয়ে যাওয়া হচ্ছে…</p>
        <Link href="/download" className="btn-primary mt-5">
          চালিয়ে যান
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-describedby="reset-intro">
      <h1 className="text-2xl font-semibold text-white sm:text-[1.75rem]">নতুন Password সেট করুন</h1>
      <p id="reset-intro" className="mb-6 mt-2 text-[15px] leading-relaxed">
        এমন একটি Password দিন যা অন্য কোথাও ব্যবহার করেন না: অন্তত {PASSWORD_MIN}টি অক্ষর, তার মধ্যে একটি অক্ষর এবং একটি
        সংখ্যা। এরপরই Sign in হয়ে যাবেন।
      </p>

      {error && (
        <Alert tone="danger" className="mb-4" onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      <div className="space-y-4">
        <PasswordInput
          ref={passwordRef}
          id="reset-password"
          name="new-password"
          label="নতুন Password"
          showStrength
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={e => {
            setPassword(e.target.value)
            setError(null)
          }}
          disabled={submitting}
          error={passwordError}
        />
        <PasswordInput
          ref={confirmRef}
          id="reset-confirm"
          name="confirm-password"
          label="নতুন Password আবার লিখুন"
          autoComplete="new-password"
          value={confirm}
          onChange={e => {
            setConfirm(e.target.value)
            setError(null)
          }}
          disabled={submitting}
          error={confirmError}
        />
      </div>

      <button type="submit" className="btn-primary w-full mt-6" disabled={submitting}>
        {submitting ? (
          <>
            <Spinner size="sm" label={null} /> Save হচ্ছে…
          </>
        ) : (
          'Password Save করে Sign in করুন'
        )}
      </button>
      <p className="mt-4 text-sm leading-relaxed text-slate-400">
        Password পরিবর্তন করলে অন্য সব ডিভাইস থেকে Sign out হয়ে যাবেন।
      </p>
    </form>
  )
}
