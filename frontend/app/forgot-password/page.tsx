'use client'
// frontend/app/forgot-password/page.tsx
//
// Request a password-reset link. The API answers with the same neutral
// message whether or not the email belongs to an approved account (no
// account enumeration), so this page never says "no such user" either.
// While the server can't send email, it points to WhatsApp instead.

import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { Alert, Field, PageLoader, Spinner, describedBy } from '@/components/ui'
import { apiErrorMessage, apiErrorStatus, forgotPassword } from '@/lib/api'
import { validateEmail } from '@/lib/validation'
import { CONTACT } from '@/lib/contact'
import { WhatsAppIcon } from '@/components/ContactCard'
import { useEmailOn } from '@/lib/server'
import { bnError, translateServerText } from '@/lib/serverText'

/** Seconds before "Resend" is offered again (the API allows 3 links per email per hour). */
const RESEND_COOLDOWN = 60
const FALLBACK_MESSAGE =
  'এই ইমেইলে কোনো অনুমোদিত অ্যাকাউন্ট থাকলে রিসেট লিংক পাঠানো হচ্ছে। ইনবক্স আর Spam ফোল্ডার দেখুন।'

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

export default function ForgotPasswordPage() {
  return (
    <div className="flex min-h-svh flex-col">
      <Navbar />
      <main id="main" className="container-page flex-1 py-10 sm:py-20">
        <div className="mx-auto w-full max-w-sm">
          <div>
            <Suspense fallback={<PageLoader fullScreen={false} label="লোড হচ্ছে…" />}>
              <ForgotPasswordForm />
            </Suspense>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  )
}

function ForgotPasswordForm() {
  const params = useSearchParams()
  const emailOn = useEmailOn()
  // Prefilled when the visitor came from the sign-in form with an email typed.
  const [email, setEmail] = useState(() => params.get('email') ?? '')
  const [touched, setTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<{ message: string; status?: number } | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const focusAfterRef = useFocusWhenIdle(submitting)

  const check = validateEmail(email)
  const emailError = (submitted || (touched && email.trim())) && !check.ok ? bnError(check.error) : null

  // Count the resend cooldown down once a second.
  useEffect(() => {
    if (cooldown <= 0) return
    const id = window.setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => window.clearTimeout(id)
  }, [cooldown])

  // Announce the confirmation by moving focus to it.
  useEffect(() => {
    if (sentTo) headingRef.current?.focus()
  }, [sentTo])

  async function send(address: string) {
    setSubmitting(true)
    setError(null)
    try {
      const res = await forgotPassword(address)
      setMessage(translateServerText(res.message) || FALLBACK_MESSAGE)
      setSentTo(address)
      setCooldown(RESEND_COOLDOWN)
      // A resend keeps the confirmation on screen; its button is now on cooldown.
      if (sentTo) focusAfterRef.current = headingRef.current
    } catch (err) {
      setError({
        message: apiErrorMessage(err, 'লিংক পাঠানো যায়নি। আবার চেষ্টা করুন।'),
        status: apiErrorStatus(err),
      })
      focusAfterRef.current = sentTo ? headingRef.current : emailRef.current
    } finally {
      setSubmitting(false)
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (!check.ok) {
      document.getElementById('forgot-email')?.focus()
      return
    }
    await send(check.value)
  }

  if (sentTo) {
    return (
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-white sm:text-[1.75rem] outline-none">
          ইমেইল দেখুন
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed">{message}</p>

        <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed marker:text-slate-600">
          <li>
            <span>
              পাঠানো হয়েছে <span className="break-all text-white">{sentTo}</span> ঠিকানায়। লিংকটি{' '}
              60 মিনিট কার্যকর থাকবে, আর একবারই ব্যবহার করা যাবে।
            </span>
          </li>
          <li>
            <span>কয়েক মিনিটেও না এলে Spam বা Promotions দেখুন, তারপর আবার পাঠান।</span>
          </li>
          <li>
            <span>
              লিংক শুধু অনুমোদিত অ্যাকাউন্টে পাঠানো হয়। এখনো অনুমোদনের অপেক্ষায়? অ্যাডমিন অনুমোদন দিলেই ইমেইলে
              পাসওয়ার্ড পাবেন।
            </span>
          </li>
        </ul>

        {error && (
          <Alert tone={error.status === 429 ? 'warning' : 'danger'} className="mt-5" onDismiss={() => setError(null)}>
            {error.message}
          </Alert>
        )}

        <div className="mt-6 grid gap-2.5">
          <Link href="/#auth" className="btn-primary w-full">
            সাইন ইনে ফিরে যান
          </Link>
          <button
            type="button"
            onClick={() => send(sentTo)}
            disabled={cooldown > 0 || submitting}
            className="btn-secondary w-full"
          >
            {submitting && <Spinner size="sm" label={null} />}
            {cooldown > 0 ? (
              <span>
                <span className="tabular-nums">{cooldown}</span> সেকেন্ড পর আবার পাঠানো যাবে
              </span>
            ) : (
              'আবার লিংক পাঠান'
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setSentTo(null)
              setSubmitted(false)
              setError(null)
            }}
            className="btn-ghost w-full"
          >
            অন্য ইমেইল দিন
          </button>
        </div>
      </div>
    )
  }

  if (!emailOn) {
    return (
      <div>
        <h1 className="text-2xl font-semibold text-white sm:text-[1.75rem]">পাসওয়ার্ড ভুলে গেছেন?</h1>
        <p className="mt-2 text-[15px] leading-relaxed">
          WhatsApp-এ আপনার মোবাইল নম্বর জানান, নতুন পাসওয়ার্ড পাঠিয়ে দেব।
        </p>
        <a href={CONTACT.whatsappLink} target="_blank" rel="noopener noreferrer" className="btn-primary mt-6 w-full">
          <WhatsAppIcon className="h-5 w-5" />
          WhatsApp-এ লিখুন
        </a>
        <p className="mt-6 text-[15px]">
          <Link href="/#auth" className="text-link link-tap">
            সাইন ইনে ফিরে যান
          </Link>
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-describedby="forgot-intro">
      <h1 className="text-2xl font-semibold text-white sm:text-[1.75rem]">পাসওয়ার্ড ভুলে গেছেন?</h1>
      <p id="forgot-intro" className="mb-6 mt-2 text-[15px] leading-relaxed">
        অ্যাকাউন্টের ইমেইল দিন, নতুন পাসওয়ার্ড দেওয়ার লিংক পাঠিয়ে দেব।
      </p>
      {error && (
        <Alert tone={error.status === 429 ? 'warning' : 'danger'} className="mb-4" onDismiss={() => setError(null)}>
          {error.message}
        </Alert>
      )}

      <Field
        htmlFor="forgot-email"
        label="ইমেইল ঠিকানা"
        error={emailError}
      >
        <input
          ref={emailRef}
          id="forgot-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={254}
          placeholder="you@example.com"
          value={email}
          onChange={e => {
            setEmail(e.target.value)
            setError(null)
          }}
          onBlur={() => setTouched(true)}
          disabled={submitting}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={describedBy('forgot-email', emailError)}
          className="input-field"
        />
      </Field>

      <button type="submit" className="btn-primary w-full mt-6" disabled={submitting}>
        {submitting ? (
          <>
            <Spinner size="sm" label={null} /> লিংক পাঠানো হচ্ছে…
          </>
        ) : (
          'রিসেট লিংক পাঠান'
        )}
      </button>

      <p className="mt-8 border-t border-line pt-5 text-[15px] leading-relaxed">
        ইমেইল ছাড়া অ্যাকাউন্ট খুলেছেন?{' '}
        <a href={CONTACT.whatsappLink} target="_blank" rel="noopener noreferrer" className="text-link">
          WhatsApp-এ
        </a>{' '}
        আপনার মোবাইল নম্বর জানান, নতুন পাসওয়ার্ড পাঠিয়ে দেব।
      </p>
      <p className="mt-3 text-[15px]">
        <Link href="/#auth" className="text-link link-tap">
          সাইন ইনে ফিরে যান
        </Link>
      </p>
    </form>
  )
}
