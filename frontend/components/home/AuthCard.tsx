'use client'
// components/home/AuthCard.tsx
//
// Sign in / open an account, beside the headline of the home page. A new
// account waits for the admin's approval; the password then comes by email,
// or on WhatsApp for people without one and while the server can't send any.

import {
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { KeyRound, LogIn } from 'lucide-react'
import { Alert, Field, PasswordInput, Spinner, describedBy, useToast } from '@/components/ui'
import { apiErrorMessage, apiErrorStatus, login, register, type PublicUser } from '@/lib/api'
import { creditsBn, useCreditRules } from '@/lib/credits'
import { formatPhone } from '@/lib/format'
import { classifyLogin, errorOf, validateEmail, validateName, validatePhone, NAME_MAX } from '@/lib/validation'
import { useEmailOn } from '@/lib/server'
import { bnError, translateServerText } from '@/lib/serverText'

export type AuthTab = 'signin' | 'request'

/** Longest "Institution / department" we accept (the API allows more; this keeps rows tidy). */
const NOTE_MAX = 120
/** After this long, tell the user the free-tier server is probably waking up. */
const SLOW_REQUEST_MS = 8000

function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? ''
}

/**
 * Set `.current` to an element in a submit handler; it gets focus once `busy`
 * is false again. Inputs are disabled while a request runs, and a disabled
 * element can't take focus, so focusing straight from the catch block fails.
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

export interface AuthCardProps {
  tab: AuthTab
  onTabChange: (tab: AuthTab) => void
  loginValue: string
  onLoginValueChange: (value: string) => void
  user: PublicUser | null
  redirecting: boolean
  onOpenAuth: (tab: AuthTab, prefillLogin?: string) => void
}

const TABS: { id: AuthTab; label: string }[] = [
  { id: 'signin', label: 'সাইন ইন' },
  { id: 'request', label: 'নতুন অ্যাকাউন্ট' },
]

export function AuthCard({ tab, onTabChange, loginValue, onLoginValueChange, user, redirecting, onOpenAuth }: AuthCardProps) {
  if (user) {
    return (
      <div className="surface-card p-5 sm:p-7">
        <SignedInPanel user={user} redirecting={redirecting} />
      </div>
    )
  }

  function onTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    const index = TABS.findIndex(t => t.id === tab)
    let next = -1
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = TABS.length - 1
    if (next < 0) return
    event.preventDefault()
    onTabChange(TABS[next].id)
    document.getElementById(`auth-tab-${TABS[next].id}`)?.focus()
  }

  return (
    <div className="surface-card px-5 pb-6 pt-2 sm:px-7 sm:pb-7 sm:pt-3">
      <div
        role="tablist"
        aria-label="সাইন ইন অথবা নতুন অ্যাকাউন্ট"
        className="tabs"
      >
        {TABS.map(({ id, label }) => {
          const selected = tab === id
          return (
            <button
              key={id}
              id={`auth-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`auth-panel-${id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onTabChange(id)}
              onKeyDown={onTabKeyDown}
            >
              {label}
            </button>
          )
        })}
      </div>

      {/* Both panels stay mounted so typed values survive switching tabs. */}
      <div
        id="auth-panel-signin"
        role="tabpanel"
        aria-labelledby="auth-tab-signin"
        hidden={tab !== 'signin'}
        className="relative pt-5 sm:pt-6"
      >
        <Suspense fallback={null}>
          <SessionExpiredNotice />
        </Suspense>
        <SignInForm value={loginValue} onValueChange={onLoginValueChange} onRequestAccess={() => onOpenAuth('request')} />
      </div>

      <div
        id="auth-panel-request"
        role="tabpanel"
        aria-labelledby="auth-tab-request"
        hidden={tab !== 'request'}
        className="relative pt-5 sm:pt-6"
      >
        <RequestAccessForm onSignIn={prefill => onOpenAuth('signin', prefill)} />
      </div>
    </div>
  )
}

/** Explains why a visitor landed here after their session ended (`/?session=expired`). */
function SessionExpiredNotice() {
  const params = useSearchParams()
  const [dismissed, setDismissed] = useState(false)
  if (dismissed || params.get('session') !== 'expired') return null
  return (
    <Alert tone="warning" title="আপনার সেশন শেষ হয়েছে" onDismiss={() => setDismissed(true)} className="mb-5">
      নিরাপত্তার জন্য আপনাকে সাইন আউট করা হয়েছে। চালিয়ে যেতে আবার সাইন ইন করুন।
    </Alert>
  )
}

function SignedInPanel({ user, redirecting }: { user: PublicUser; redirecting: boolean }) {
  const name = firstName(user.name)
  if (redirecting) {
    return (
      <div className="flex flex-col items-center text-center py-6 gap-3" role="status">
        <Spinner size="lg" label={null} className="text-indigo-400" />
        <p className="text-sm text-slate-300">সাইন ইন হয়েছে, ডাউনলোড পেজে নিয়ে যাচ্ছি…</p>
        <Link href="/download" className="text-link text-sm">
          এখনই যান
        </Link>
      </div>
    )
  }
  return (
    <div>
      <h2 className="text-xl font-semibold text-white">{name ? `আবার স্বাগতম, ${name}` : 'আপনি সাইন ইন করে আছেন'}</h2>
      <p className="mt-1.5 text-sm text-slate-400">
        সাইন ইন করা আছে: <span className="text-slate-200">{user.email || formatPhone(user.phone)}</span>
      </p>
      <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
        <Link href="/download" className="btn-primary">
          ডাউনলোড পেজে যান
        </Link>
        <Link href="/account" className="btn-secondary">
          অ্যাকাউন্ট
        </Link>
      </div>
    </div>
  )
}

// ── Sign in ───────────────────────────────────────────────────────────────────

interface FormMessage {
  message: string
  status?: number
}

interface SignInFormProps {
  value: string
  onValueChange: (value: string) => void
  onRequestAccess: () => void
}

function SignInForm({ value, onValueChange, onRequestAccess }: SignInFormProps) {
  const router = useRouter()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [loginTouched, setLoginTouched] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [slow, setSlow] = useState(false)
  const [formError, setFormError] = useState<FormMessage | null>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const focusAfterRef = useFocusWhenIdle(submitting)

  const loginCheck = classifyLogin(value)
  const loginError = (submitted || (loginTouched && value.trim())) && !loginCheck.ok ? bnError(loginCheck.error) : null
  const passwordError = submitted && !password ? 'পাসওয়ার্ড লিখুন।' : null
  const forgotHref =
    loginCheck.ok && loginCheck.kind === 'email'
      ? `/forgot-password?email=${encodeURIComponent(loginCheck.value)}`
      : '/forgot-password'

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setFormError(null)
    if (!loginCheck.ok) {
      document.getElementById('signin-login')?.focus()
      return
    }
    if (!password) {
      passwordRef.current?.focus()
      return
    }

    setSubmitting(true)
    const slowTimer = window.setTimeout(() => setSlow(true), SLOW_REQUEST_MS)
    try {
      const { user } = await login(loginCheck.value, password)
      const name = firstName(user.name)
      if (user.temp_password) {
        toast.warning('আপনি অস্থায়ী পাসওয়ার্ড ব্যবহার করছেন', {
          description: 'অ্যাকাউন্ট নিরাপদ রাখতে নিজের পাসওয়ার্ড সেট করুন।',
          duration: 12000,
          action: { label: 'এখনই বদলান', onClick: () => router.push('/account#password') },
        })
      } else {
        toast.success(name ? `আবার স্বাগতম, ${name}!` : 'আবার স্বাগতম!')
      }
      router.replace('/download')
    } catch (err) {
      const status = apiErrorStatus(err)
      setFormError({ message: apiErrorMessage(err, 'সাইন ইন হয়নি। আবার চেষ্টা করুন।'), status })
      if (status === 401) {
        // Clear the wrong password without flagging the now-empty field as
        // "Please enter your password." under the "Incorrect…" message.
        setPassword('')
        setSubmitted(false)
      }
      focusAfterRef.current = status === 401 ? passwordRef.current : submitRef.current
    } finally {
      window.clearTimeout(slowTimer)
      setSlow(false)
      setSubmitting(false)
    }
  }

  // 403 covers "waiting for approval", "blocked" and "no password yet": not
  // the visitor's mistake, so it's shown as a notice rather than an error.
  const needsPassword = formError ? /password yet|forgot password|পাসওয়ার্ড সেট|পাসওয়ার্ড ভুলে/i.test(formError.message) : false
  const errorTone = formError?.status === 403 || formError?.status === 429 ? 'warning' : 'danger'

  return (
    <form onSubmit={onSubmit} noValidate className="relative" aria-describedby="signin-intro">
      <h2 className="sr-only">সাইন ইন</h2>
      <p id="signin-intro" className="sr-only">
        অ্যাকাউন্ট খোলার সময় দেওয়া ইমেইল বা মোবাইল নম্বর দিয়ে সাইন ইন করুন।
      </p>

      {formError && (
        <Alert
          tone={errorTone}
          className="mb-4"
          onDismiss={() => setFormError(null)}
          action={
            needsPassword ? (
              <Link href={forgotHref} className="btn-outline btn-sm">
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                পাসওয়ার্ড সেট করুন
              </Link>
            ) : undefined
          }
        >
          {formError.message}
        </Alert>
      )}

      <div className="space-y-4">
        <Field htmlFor="signin-login" label="ইমেইল বা মোবাইল নম্বর" error={loginError}>
          <input
            id="signin-login"
            name="login"
            type="text"
            inputMode="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="01XXXXXXXXX বা ইমেইল"
            value={value}
            onChange={e => {
              onValueChange(e.target.value)
              setFormError(null)
            }}
            onBlur={() => setLoginTouched(true)}
            disabled={submitting}
            aria-invalid={loginError ? true : undefined}
            aria-describedby={describedBy('signin-login', loginError)}
            className="input-field"
          />
        </Field>

        <PasswordInput
          ref={passwordRef}
          id="signin-password"
          name="password"
          label="পাসওয়ার্ড"
          labelAside={
            <Link
              href={forgotHref}
              className="link-tap text-link text-sm"
            >
              পাসওয়ার্ড ভুলে গেছেন?
            </Link>
          }
          autoComplete="current-password"
          value={password}
          onChange={e => {
            setPassword(e.target.value)
            setFormError(null)
          }}
          disabled={submitting}
          error={passwordError}
        />
      </div>

      <button ref={submitRef} type="submit" className="btn-primary w-full mt-6" disabled={submitting}>
        {submitting ? (
          <>
            <Spinner size="sm" label={null} /> সাইন ইন হচ্ছে…
          </>
        ) : (
          <>
            সাইন ইন
          </>
        )}
      </button>
      <p aria-live="polite" className="empty:hidden mt-3 text-center text-xs text-slate-400">
        {slow ? 'সার্ভার চালু হচ্ছে। দিনের প্রথম সাইন ইনে এক মিনিট পর্যন্ত লাগতে পারে।' : ''}
      </p>

      <p className="mt-5 text-sm text-slate-400">
        অ্যাকাউন্ট নেই?{' '}
        <button type="button" onClick={onRequestAccess} className="link-tap text-link">
          নতুন অ্যাকাউন্ট খুলুন
        </button>
      </p>
    </form>
  )
}

// ── Request access ────────────────────────────────────────────────────────────

type RequestField = 'name' | 'email' | 'phone'

interface RequestSuccess {
  name: string
  email: string | null
  phone: string
  message: string
}

function RequestAccessForm({ onSignIn }: { onSignIn: (prefill: string) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [touched, setTouched] = useState<Record<RequestField, boolean>>({ name: false, email: false, phone: false })
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [slow, setSlow] = useState(false)
  const [formError, setFormError] = useState<FormMessage | null>(null)
  const [success, setSuccess] = useState<RequestSuccess | null>(null)
  const agreeId = useId()
  const rules = useCreditRules()
  const emailOn = useEmailOn()
  const emailHint = emailOn
    ? 'দিলে পাসওয়ার্ড এখানে যাবে আর নিজেই পাসওয়ার্ড রিসেট করতে পারবেন। না থাকলে খালি রাখুন, পাসওয়ার্ড WhatsApp-এ পাবেন।'
    : 'না দিলেও চলে। দিলে পরে ইমেইল দিয়েও সাইন ইন করতে পারবেন।'
  const submitRef = useRef<HTMLButtonElement>(null)
  const focusAfterRef = useFocusWhenIdle(submitting)

  const checks = {
    name: validateName(name),
    // Optional: left empty, the phone number is the login and the password comes on WhatsApp.
    email: email.trim() ? validateEmail(email) : { ok: true as const, value: null },
    phone: validatePhone(phone),
  }
  const show = (field: RequestField) => submitted || (touched[field] && (field === 'name' ? name : field === 'email' ? email : phone).trim() !== '')
  const errors: Record<RequestField, string | null> = {
    name: show('name') ? bnError(errorOf(checks.name)) : null,
    email: show('email') ? bnError(errorOf(checks.email)) : null,
    phone: show('phone') ? bnError(errorOf(checks.phone)) : null,
  }
  const agreeError = submitted && !agreed ? 'চালিয়ে যেতে ব্যবহারের শর্তাবলি ও প্রাইভেসি পলিসিতে সম্মতি দিন।' : null
  const phoneHint = checks.phone.ok
    ? `এভাবে সেভ হবে: ${formatPhone(checks.phone.value)}`
    : 'বাংলাদেশি মোবাইল নম্বর, যেমন 01712-345678। বিদেশি নম্বর হলে + আর দেশের কোড দিয়ে শুরু করুন।'

  const touch = (field: RequestField) => setTouched(t => (t[field] ? t : { ...t, [field]: true }))

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setFormError(null)
    const firstInvalid = (['name', 'email', 'phone'] as const).find(field => !checks[field].ok)
    if (firstInvalid) {
      document.getElementById(`request-${firstInvalid}`)?.focus()
      return
    }
    if (!agreed) {
      document.getElementById(agreeId)?.focus()
      return
    }
    if (!checks.name.ok || !checks.email.ok || !checks.phone.ok) return

    setSubmitting(true)
    const slowTimer = window.setTimeout(() => setSlow(true), SLOW_REQUEST_MS)
    try {
      const body = {
        name: checks.name.value,
        email: checks.email.value,
        phone: checks.phone.value,
        note: note.trim() || null,
      }
      const { message } = await register(body)
      setSuccess({ name: body.name, email: body.email ?? null, phone: body.phone, message })
    } catch (err) {
      setFormError({
        message: apiErrorMessage(err, 'অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।'),
        status: apiErrorStatus(err),
      })
      focusAfterRef.current = submitRef.current
    } finally {
      window.clearTimeout(slowTimer)
      setSlow(false)
      setSubmitting(false)
    }
  }

  function startOver() {
    setSuccess(null)
    setSubmitted(false)
    setTouched({ name: false, email: false, phone: false })
    setName('')
    setEmail('')
    setPhone('')
    setNote('')
    setAgreed(false)
  }

  if (success) {
    return <RequestSuccessPanel success={success} onSignIn={() => onSignIn(success.email ?? success.phone)} onStartOver={startOver} />
  }

  const isDuplicate = formError?.status === 409
  // Prefill the sign-in form with whichever value is already registered.
  const duplicatePrefill =
    /phone|মোবাইল|ফোন/i.test(formError?.message ?? '') && checks.phone.ok
      ? checks.phone.value
      : checks.email.ok && checks.email.value
      ? checks.email.value
      : checks.phone.ok
      ? checks.phone.value
      : ''

  return (
    <form onSubmit={onSubmit} noValidate className="relative" aria-describedby="request-intro">
      <h2 className="sr-only">নতুন অ্যাকাউন্ট</h2>
      <p id="request-intro" className="mb-5 text-sm leading-relaxed text-slate-400">
        অ্যাডমিন অনুমোদন দিলে পাসওয়ার্ড পাবেন
        {rules.enabled && rules.free_credits > 0 ? `, সাথে ${creditsBn(rules.free_credits)} ফ্রি` : ''}।
      </p>

      {formError && (
        <Alert
          tone={isDuplicate || formError.status === 429 ? 'warning' : 'danger'}
          className="mb-4"
          onDismiss={() => setFormError(null)}
          action={
            isDuplicate ? (
              <>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => onSignIn(duplicatePrefill)}
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  সাইন ইন
                </button>
                <Link
                  href={
                    checks.email.ok && checks.email.value
                      ? `/forgot-password?email=${encodeURIComponent(checks.email.value)}`
                      : '/forgot-password'
                  }
                  className="btn-outline btn-sm"
                >
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                  পাসওয়ার্ড রিসেট
                </Link>
              </>
            ) : undefined
          }
        >
          {formError.message}
        </Alert>
      )}

      <div className="space-y-4">
        <Field htmlFor="request-name" label="পুরো নাম" error={errors.name}>
          <input
            id="request-name"
            name="name"
            type="text"
            autoComplete="name"
            autoCapitalize="words"
            maxLength={NAME_MAX + 20}
            placeholder="যেমন: নুসরাত জাহান"
            value={name}
            onChange={e => {
              setName(e.target.value)
              setFormError(null)
            }}
            onBlur={() => touch('name')}
            disabled={submitting}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describedBy('request-name', errors.name)}
            className="input-field"
          />
        </Field>

        <Field
          htmlFor="request-email"
          label="ইমেইল"
          optional
          error={errors.email}
          hint={emailHint}
        >
          <input
            id="request-email"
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
              setFormError(null)
            }}
            onBlur={() => touch('email')}
            disabled={submitting}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={describedBy('request-email', errors.email, emailHint)}
            className="input-field"
          />
        </Field>

        <Field htmlFor="request-phone" label="মোবাইল নম্বর" error={errors.phone} hint={phoneHint}>
          <input
            id="request-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={20}
            placeholder="01XXXXXXXXX"
            value={phone}
            onChange={e => {
              setPhone(e.target.value)
              setFormError(null)
            }}
            onBlur={() => touch('phone')}
            disabled={submitting}
            aria-invalid={errors.phone ? true : undefined}
            aria-describedby={describedBy('request-phone', errors.phone, phoneHint)}
            className="input-field"
          />
        </Field>

        <Field
          htmlFor="request-note"
          label="প্রতিষ্ঠান / বিভাগ"
          optional
          hint="অ্যাডমিনকে আপনাকে চিনতে সাহায্য করে।"
        >
          <input
            id="request-note"
            name="organization"
            type="text"
            autoComplete="organization"
            maxLength={NOTE_MAX}
            placeholder="যেমন: ঢাকা বিশ্ববিদ্যালয়, CSE"
            value={note}
            onChange={e => setNote(e.target.value)}
            disabled={submitting}
            aria-describedby={describedBy('request-note', null, 'অ্যাডমিনকে আপনাকে চিনতে সাহায্য করে।')}
            className="input-field"
          />
        </Field>

        <div>
          <label
            htmlFor={agreeId}
            className={`flex items-start gap-3 rounded-lg p-2 -m-2 cursor-pointer text-sm leading-relaxed ${
              agreeError ? 'text-red-300' : 'text-slate-300'
            }`}
          >
            <input
              id={agreeId}
              type="checkbox"
              checked={agreed}
              onChange={e => setAgreed(e.target.checked)}
              disabled={submitting}
              aria-invalid={agreeError ? true : undefined}
              aria-describedby={agreeError ? `${agreeId}-error` : undefined}
              className="mt-1 h-4 w-4 flex-shrink-0 cursor-pointer accent-[#0a7a52]"
            />
            <span>
              <Link href="/terms" target="_blank" rel="noopener noreferrer" className="text-link">
                ব্যবহারের শর্তাবলি
              </Link>{' '}
              ও{' '}
              <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="text-link">
                প্রাইভেসি পলিসি
              </Link>
              -তে সম্মতি দিচ্ছি।
            </span>
          </label>
          <div id={`${agreeId}-error`} aria-live="polite" className="empty:hidden">
            {agreeError && <p className="mt-2 text-xs text-red-400">{agreeError}</p>}
          </div>
        </div>
      </div>

      <button ref={submitRef} type="submit" className="btn-primary w-full mt-6" disabled={submitting}>
        {submitting ? (
          <>
            <Spinner size="sm" label={null} /> অনুরোধ পাঠানো হচ্ছে…
          </>
        ) : (
          <>
            অ্যাকাউন্টের অনুরোধ পাঠান
          </>
        )}
      </button>
      <p aria-live="polite" className="empty:hidden mt-3 text-center text-xs text-slate-400">
        {slow ? 'সার্ভার চালু হচ্ছে। প্রথমবার এক মিনিট পর্যন্ত লাগতে পারে।' : ''}
      </p>
    </form>
  )
}

function RequestSuccessPanel({
  success,
  onSignIn,
  onStartOver,
}: {
  success: RequestSuccess
  onSignIn: () => void
  onStartOver: () => void
}) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const emailOn = useEmailOn()
  const name = firstName(success.name)

  // Move focus to the confirmation so screen readers announce it.
  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  const steps: { title: string; body: ReactNode }[] = [
    {
      title: 'অ্যাডমিন আপনার অনুরোধ দেখবেন',
      body: 'প্রতিটি অনুরোধ হাতে যাচাই করা হয়, তাই কত সময় লাগবে তা অ্যাডমিনের ওপর নির্ভর করে।',
    },
    success.email && emailOn
      ? {
          title: 'ইমেইলে পাসওয়ার্ড পাবেন',
          body: (
            <>
              পাঠানো হবে <span className="text-slate-200 break-all">{success.email}</span> ঠিকানায়। না পেলে Spam বা
              Promotions ফোল্ডার দেখুন।
            </>
          ),
        }
      : {
          title: 'WhatsApp-এ পাসওয়ার্ড পাবেন',
          body: (
            <>
              পাঠানো হবে <span className="text-slate-200 whitespace-nowrap">{formatPhone(success.phone)}</span> নম্বরে।
              নম্বরটিতে WhatsApp চালু রাখুন।
            </>
          ),
        },
    {
      title: 'সাইন ইন করে নিজের পাসওয়ার্ড সেট করুন',
      body: (
        <>
          {success.email ? 'ইমেইল বা ' : ''}
          <span className="text-slate-200 whitespace-nowrap">{formatPhone(success.phone)}</span> আর অস্থায়ী পাসওয়ার্ড দিয়ে
          সাইন ইন করুন, তারপর অ্যাকাউন্ট পেজে পাসওয়ার্ড বদলে নিন।
        </>
      ),
    },
  ]

  return (
    <div className="fade-up">
      <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold text-white outline-none">
        অনুরোধ পাঠানো হয়েছে{name ? `, ${name}` : ''}
      </h2>
      <p role="status" className="mt-1.5 text-sm text-slate-400">
        {translateServerText(success.message) || 'আপনার অনুরোধ অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে।'}
      </p>

      <ol className="mt-5 list-decimal space-y-3.5 pl-5 text-sm marker:text-slate-400">
        {steps.map(step => (
          <li key={step.title} className="pl-1.5">
            <p className="font-semibold text-white">{step.title}</p>
            <p className="mt-0.5 leading-relaxed text-slate-400">{step.body}</p>
          </li>
        ))}
      </ol>

      <p className="mt-5 border-t border-line pt-4 text-sm leading-relaxed text-slate-400">
        অনুমোদনের আগে সাইন ইন করলে দেখাবে অ্যাকাউন্ট অপেক্ষায় আছে। আবার অনুরোধ পাঠানোর দরকার নেই।
      </p>

      <div className="mt-5 grid gap-2.5">
        <button type="button" onClick={onSignIn} className="btn-primary w-full">
          সাইন ইন করতে যান
        </button>
        <button type="button" onClick={onStartOver} className="btn-ghost w-full">
          অন্য কারও জন্য অনুরোধ করুন
        </button>
      </div>
    </div>
  )
}
