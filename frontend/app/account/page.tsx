'use client'
// frontend/app/account/page.tsx
//
// The signed-in user's account: profile details, credits, password change (with a nudge while the admin-issued temporary password is
// still in use) and sign-out.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { Alert, PageLoader, PasswordInput, Spinner, useToast } from '@/components/ui'
import { apiErrorMessage, apiErrorStatus, changePassword, type PublicUser } from '@/lib/api'
import { useSession } from '@/lib/auth'
import { creditsBn } from '@/lib/credits'
import { EMPTY, formatDateBn, formatNumber, formatPhone } from '@/lib/format'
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

// ═════════════════════════════════════════════════════════════════════════════
// Page
// ═════════════════════════════════════════════════════════════════════════════

export default function AccountPage() {
  const { user, loading, error, refresh, signOut } = useSession({ required: true })

  let content: ReactNode
  if (user) {
    content = <AccountContent user={user} signOut={signOut} />
  } else if (error && !loading) {
    content = (
      <div className="max-w-md">
        <Alert tone="danger" title="আপনার Account লোড করা যায়নি">
          {error}
        </Alert>
        <button type="button" onClick={() => refresh().catch(() => undefined)} className="btn-primary w-full mt-4">
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          আবার চেষ্টা করুন
        </button>
      </div>
    )
  } else {
    content = <PageLoader label="আপনার Account লোড হচ্ছে…" />
  }

  return (
    <div className="flex min-h-svh flex-col">
      <Navbar />
      <main id="main" className="container-page flex-1 py-8 sm:py-12">
        {content}
      </main>
      <Footer />
    </div>
  )
}

/** One part of the page: what it is on the left, the thing itself on the right. */
function Part({ id, title, text, children }: { id: string; title: string; text?: ReactNode; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-20 gap-x-16 border-t border-line py-8 md:grid md:grid-cols-[17rem_minmax(0,1fr)] sm:py-10"
    >
      <div>
        <h2 id={`${id}-title`} className="text-lg font-semibold text-white">
          {title}
        </h2>
        {text && <div className="mt-1 text-sm leading-relaxed text-slate-400">{text}</div>}
      </div>
      <div className="mt-5 max-w-xl md:mt-0">{children}</div>
    </section>
  )
}

function AccountContent({ user, signOut }: { user: PublicUser; signOut: () => void }) {
  // Arriving via /account#password (Navbar's temporary-password nudge): the
  // section didn't exist while the session loaded, so scroll to it now.
  useEffect(() => {
    if (window.location.hash !== '#password') return
    document.getElementById('password')?.scrollIntoView({ block: 'start' })
  }, [])

  function goToPasswordForm() {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById('password')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    document.getElementById('current-password')?.focus({ preventScroll: true })
  }

  return (
    <>
      <h1 className="mb-7 text-[1.625rem] font-semibold text-white sm:mb-9 sm:text-3xl">Account</h1>

      {user.temp_password && (
        <Alert
          tone="info"
          title="নিজের Password সেট করুন"
          className="mb-8"
          action={
            <button type="button" onClick={goToPasswordForm} className="btn-outline">
              Password পরিবর্তন করুন
            </button>
          }
        >
          আপনি একটি অস্থায়ী Password ব্যবহার করছেন। নিরাপত্তার জন্য এখনই নিজের Password সেট করুন।
        </Alert>
      )}

      <Part id="profile" title="আপনার তথ্য" text="কিছু পরিবর্তন করতে আমাদের জানান।">
        <dl className="text-[15px]">
          {[
            ['নাম', user.name || EMPTY],
            ['মোবাইল নম্বর', formatPhone(user.phone)],
            ['Email', user.email || EMPTY],
            ['Account খোলা', formatDateBn(user.created_at, { time: false })],
            ['মোট Download', formatNumber(user.total_downloads ?? user.usage.used)],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-6 border-b border-line py-3 first:pt-0">
              <dt className="flex-shrink-0 text-slate-400">{label}</dt>
              <dd className="min-w-0 break-words text-right text-white">{value}</dd>
            </div>
          ))}
        </dl>
      </Part>

      {user.credits && (
        <Part id="credits" title="Credit">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-[15px]">
              <span className="block text-2xl font-semibold tabular-nums text-white">{creditsBn(user.credits.balance)}</span>
              মোট ব্যবহৃত {formatNumber(user.credits.used)}
            </p>
            <Link href="/credits" className="btn-secondary">
              Recharge ও Credit History
            </Link>
          </div>
        </Part>
      )}

      <ChangePasswordSection user={user} />

      <Part
        id="signout"
        title="Sign out"
        text="এই ডিভাইসে 30 দিন পর্যন্ত Sign in থাকবেন। ফোন হারালে Password পরিবর্তন করুন, তাহলে অন্য সব ডিভাইস থেকে Sign out হয়ে যাবে।"
      >
        <button type="button" onClick={signOut} className="btn-secondary">
          Sign out
        </button>
      </Part>
    </>
  )
}

// ── Change password ───────────────────────────────────────────────────────────

function ChangePasswordSection({ user }: { user: PublicUser }) {
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [currentServerError, setCurrentServerError] = useState<string | null>(null)
  const [nextServerError, setNextServerError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const currentRef = useRef<HTMLInputElement>(null)
  const nextRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<HTMLInputElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const focusAfterRef = useFocusWhenIdle(submitting)

  const nextCheck = validatePassword(next)
  const confirmCheck = validatePasswordConfirm(next, confirm)
  const sameAsCurrent = Boolean(next) && next === current

  const currentError = currentServerError ?? (submitted && !current ? 'বর্তমান Password লিখুন।' : null)
  const nextError =
    nextServerError ??
    (submitted && !nextCheck.ok
      ? bnError(nextCheck.error)
      : submitted && sameAsCurrent
      ? 'বর্তমান Password থেকে আলাদা একটি Password দিন।'
      : null)
  const confirmError = submitted && nextCheck.ok && !sameAsCurrent && !confirmCheck.ok ? bnError(confirmCheck.error) : null

  const forgotHref = user.email ? `/forgot-password?email=${encodeURIComponent(user.email)}` : '/forgot-password'
  const temp = user.temp_password

  function clearMessages() {
    setFormError(null)
    setSaved(false)
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    clearMessages()
    if (!current) return currentRef.current?.focus()
    if (!nextCheck.ok || sameAsCurrent) return nextRef.current?.focus()
    if (!confirmCheck.ok) return confirmRef.current?.focus()

    setSubmitting(true)
    try {
      // Stores the new session: the old token stops working once the password changes.
      await changePassword(current, next)
      setCurrent('')
      setNext('')
      setConfirm('')
      setSubmitted(false)
      setSaved(true)
      toast.success('Password পরিবর্তন করা হয়েছে', { description: 'অন্য সব ডিভাইস থেকে Sign out করা হয়েছে।' })
    } catch (err) {
      const status = apiErrorStatus(err)
      const message = apiErrorMessage(err, 'Password পরিবর্তন করা যায়নি। আবার চেষ্টা করুন।')
      if (status === 400 && /current password|বর্তমান Password/i.test(message) && /incorrect|ভুল/i.test(message)) {
        setCurrentServerError(message)
        focusAfterRef.current = currentRef.current
      } else if (status === 400) {
        setNextServerError(message)
        focusAfterRef.current = nextRef.current
      } else {
        setFormError(message)
        focusAfterRef.current = submitRef.current
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Part
      id="password"
      title={temp ? 'নিজের Password সেট করুন' : 'Password পরিবর্তন করুন'}
      text={`অন্তত ${PASSWORD_MIN}টি অক্ষর, তার মধ্যে একটি অক্ষর এবং একটি সংখ্যা। অন্য সাইটের Password এখানে দেবেন না।`}
    >
      <form onSubmit={onSubmit} noValidate className="max-w-md">
        {/* Lets password managers save the new password against the right account. */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={user.email || user.phone || ''}
          readOnly
          hidden
        />

        {saved && (
          <Alert tone="success" className="mb-4" onDismiss={() => setSaved(false)}>
            Password পরিবর্তন করা হয়েছে। পরেরবার নতুন Password দিয়ে Sign in করবেন।
          </Alert>
        )}
        {formError && (
          <Alert tone="danger" className="mb-4" onDismiss={() => setFormError(null)}>
            {formError}
          </Alert>
        )}

        <div className="space-y-4">
          <PasswordInput
            ref={currentRef}
            id="current-password"
            name="current-password"
            label={temp ? 'অস্থায়ী Password' : 'বর্তমান Password'}
            labelAside={
              <Link href={forgotHref} className="text-link link-tap text-sm">
                ভুলে গেছেন?
              </Link>
            }
            hint={temp ? 'অনুমোদনের সময় পাওয়া Password।' : undefined}
            autoComplete="current-password"
            value={current}
            onChange={e => {
              setCurrent(e.target.value)
              setCurrentServerError(null)
              clearMessages()
            }}
            disabled={submitting}
            error={currentError}
          />
          <PasswordInput
            ref={nextRef}
            id="new-password"
            name="new-password"
            label="নতুন Password"
            showStrength
            autoComplete="new-password"
            value={next}
            onChange={e => {
              setNext(e.target.value)
              setNextServerError(null)
              clearMessages()
            }}
            disabled={submitting}
            error={nextError}
          />
          <PasswordInput
            ref={confirmRef}
            id="confirm-password"
            name="confirm-password"
            label="নতুন Password আবার লিখুন"
            autoComplete="new-password"
            value={confirm}
            onChange={e => {
              setConfirm(e.target.value)
              clearMessages()
            }}
            disabled={submitting}
            error={confirmError}
          />
        </div>

        <button ref={submitRef} type="submit" className="btn-primary w-full sm:w-auto mt-5" disabled={submitting}>
          {submitting ? (
            <>
              <Spinner size="sm" label={null} /> Save হচ্ছে…
            </>
          ) : temp ? (
            'Password Save করুন'
          ) : (
            'Password আপডেট করুন'
          )}
        </button>
      </form>
    </Part>
  )
}
