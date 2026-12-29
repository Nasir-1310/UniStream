'use client'
// components/InstallApp.tsx
//
// Installing the site as an app (PWA) with one press: "অ্যাপ ইনস্টল করুন"
// opens the browser's own install question straight away (Chrome, Edge,
// Samsung Internet). A dialog appears only when that isn't possible yet or at
// all: Chrome still holds its offer back, iPhone (Apple has no install button
// for websites, so it shows the Safari taps), Facebook's built-in browser and
// the like (one tap opens Chrome). Nothing renders inside the installed app.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Copy, Download, MonitorDown, Share, SquarePlus, X } from 'lucide-react'
import { Modal, Spinner, useToast } from '@/components/ui'
import { BrandMark } from '@/components/Brand'
import { chromeIntentUrl, installOfferWaitMs, promptInstall, useInstallState, type InstallPlatform, type InstallState } from '@/lib/pwa'

/** Ask the browser to install; true once the visitor has agreed. */
function useInstaller() {
  const toast = useToast()
  return async function install(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    const outcome = await promptInstall()
    if (outcome === 'accepted') {
      toast.success('অ্যাপ ইনস্টল হচ্ছে', { description: 'কয়েক সেকেন্ডের মধ্যে UniStream আইকন চলে আসবে।' })
    }
    return outcome
  }
}

/** One press: the browser's question, or the dialog that says what is in the way. */
function useInstallPress() {
  const state = useInstallState()
  const install = useInstaller()
  const [open, setOpen] = useState(false)
  async function press() {
    if (state.canPrompt && !state.inAppBrowser && (await install()) !== 'unavailable') return
    setOpen(true)
  }
  return { state, open, press, close: () => setOpen(false) }
}

// ── Entry points ──────────────────────────────────────────────────────────────

export interface InstallButtonProps {
  className?: string
  label?: string
  /** Label below the `sm` breakpoint. */
  shortLabel?: string
  /** Hide the icon (e.g. in a text link). */
  plain?: boolean
}

/** Installs the app. Renders nothing in the installed app and before hydration. */
export function InstallButton({ className = 'btn-primary', label = 'অ্যাপ ইনস্টল করুন', shortLabel, plain = false }: InstallButtonProps) {
  const { state, open, press, close } = useInstallPress()
  if (!state.ready) return null
  return (
    <>
      {!state.installed && (
        <button type="button" onClick={() => void press()} aria-label={shortLabel ? label : undefined} className={className}>
          {!plain && <Download className="h-4 w-4 flex-shrink-0" aria-hidden="true" />}
          {shortLabel ? (
            <>
              <span className="sm:hidden">{shortLabel}</span>
              <span className="max-sm:hidden">{label}</span>
            </>
          ) : (
            label
          )}
        </button>
      )}
      {/* Kept mounted after installing, to show the "done" step. */}
      <InstallDialog open={open} onClose={close} />
    </>
  )
}

/** "অ্যাপ ইনস্টল" as a footer list item; no empty <li> inside the app. */
export function InstallListItem({ className }: { className?: string }) {
  const install = useInstallState()
  if (!install.ready || install.installed) return null
  return (
    <li>
      <InstallButton className={className} label="অ্যাপ ইনস্টল" plain />
    </li>
  )
}

// ── The dialog ────────────────────────────────────────────────────────────────

type View =
  | 'ready' // Chrome's offer came while the dialog was open
  | 'waiting' // Chrome hasn't offered the install yet
  | 'unavailable' // ...and won't: usually the app is already installed
  | 'insecure' // opened without https, where no browser installs anything
  | 'done' // installed this visit
  | 'already' // installed earlier on this device
  | 'ios' // Safari steps (or "open Safari first")
  | 'open-in-chrome' // Android outside Chrome: hop to Chrome first
  | 'desktop-manual' // Safari on Mac, Firefox...

function dialogView(install: InstallState, gaveUp: boolean): View {
  if (install.justInstalled) return 'done'
  if (install.alreadyInstalled) return 'already'
  if (install.platform === 'ios') return 'ios'
  if (install.canPrompt && !install.inAppBrowser) return 'ready'
  if (!window.isSecureContext) return 'insecure'
  if (install.platform === 'android' && (install.inAppBrowser || !install.supportsPrompt)) return 'open-in-chrome'
  if (install.supportsPrompt && !install.inAppBrowser) return gaveUp ? 'unavailable' : 'waiting'
  return 'desktop-manual'
}

export function InstallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useInstallState()
  const install = useInstaller()
  const toast = useToast()
  // Chrome's offer didn't come in time: most likely the app is already installed.
  const [gaveUp, setGaveUp] = useState(false)
  const view = open && state.ready ? dialogView(state, gaveUp) : null
  const waiting = view === 'waiting'
  const waitMs = useMemo(() => (waiting ? installOfferWaitMs() : 0), [waiting])

  // Never wait forever: Chrome stays silent when the app is already installed.
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => setGaveUp(true), waitMs)
    return () => window.clearTimeout(timer)
  }, [waiting, waitMs])

  if (!view) return null

  async function copyLink() {
    const url = `${window.location.origin}/`
    try {
      await navigator.clipboard.writeText(url)
      toast.success('লিংক কপি হয়েছে', { description: url })
    } catch {
      toast.info('এই লিংকটি কপি করুন', { description: url })
    }
  }

  let footer: ReactNode = (
    <button type="button" onClick={onClose} className="btn-primary" data-autofocus>
      ঠিক আছে
    </button>
  )
  if (view === 'ready' || view === 'waiting' || view === 'open-in-chrome') {
    footer = (
      <>
        <button type="button" onClick={onClose} className="btn-secondary">
          এখন না
        </button>
        {view === 'open-in-chrome' ? (
          <a href={chromeIntentUrl()} className="btn-primary" data-autofocus>
            Chrome-এ খুলুন
          </a>
        ) : (
          <button
            type="button"
            onClick={() => void install().then(outcome => outcome === 'dismissed' && onClose())}
            disabled={waiting}
            className="btn-primary"
            data-autofocus
          >
            {waiting ? <Spinner size="sm" label={null} /> : <MonitorDown className="h-4 w-4" aria-hidden="true" />}
            {waiting ? 'প্রস্তুত হচ্ছে…' : 'ইনস্টল করুন'}
          </button>
        )}
      </>
    )
  }

  return (
    <Modal open onClose={onClose} size="md" icon={<BrandMark className="h-11 w-11" />} title={TITLES[view]} footer={footer}>
      <div className="space-y-3 text-[15px] leading-relaxed text-slate-300" aria-live="polite">
        <DialogBody view={view} install={state} waitMs={waitMs} onCopyLink={() => void copyLink()} />
      </div>
    </Modal>
  )
}

const TITLES: Record<View, string> = {
  ready: 'UniStream অ্যাপ ইনস্টল করুন',
  waiting: 'UniStream অ্যাপ ইনস্টল করুন',
  unavailable: 'অ্যাপটি সম্ভবত আগেই ইনস্টল করা আছে',
  insecure: 'এই ঠিকানা থেকে ইনস্টল হয় না',
  done: 'ইনস্টল হয়ে গেছে',
  already: 'অ্যাপটি আগেই ইনস্টল করা আছে',
  ios: 'iPhone-এ ইনস্টল',
  'open-in-chrome': 'Chrome-এ খুলতে হবে',
  'desktop-manual': 'UniStream অ্যাপ ইনস্টল করুন',
}

/** Where an installed app lives, per device. */
const WHERE_TO_FIND: Record<InstallPlatform, string> = {
  android: 'হোম স্ক্রিন বা অ্যাপের তালিকায় UniStream আইকন চাপলেই খুলবে।',
  ios: 'হোম স্ক্রিনে UniStream আইকন চাপলেই খুলবে।',
  desktop: 'ডেস্কটপ বা Start মেনুতে UniStream খুঁজুন, অথবা ঠিকানা বারের ডান পাশের “Open in app” আইকনে ক্লিক করুন।',
}

function DialogBody({ view, install, waitMs, onCopyLink }: { view: View; install: InstallState; waitMs: number; onCopyLink: () => void }) {
  switch (view) {
    case 'ready':
      return <p>ইনস্টল প্রস্তুত। নিচের বাটন চাপুন।</p>

    case 'waiting':
      return (
        <>
          <p>
            {waitMs > 5000
              ? 'প্রথমবার ব্রাউজার আধা মিনিটের মতো সময় নেয়। পেজটি খোলা রাখুন, প্রস্তুত হলেই বাটন চালু হবে।'
              : 'এক মুহূর্ত, ইনস্টল প্রস্তুত হচ্ছে…'}
          </p>
          <div className="progress-track" aria-hidden="true">
            <div className="progress-fill install-wait-bar" style={{ animationDuration: `${waitMs}ms` }} />
          </div>
        </>
      )

    case 'unavailable':
      return (
        <>
          <p>{WHERE_TO_FIND[install.platform]}</p>
          <p className="text-sm text-slate-400">ইনস্টল করা না থাকলে ব্রাউজারের ⋮ মেনু থেকে “Install app” চাপুন।</p>
        </>
      )

    case 'insecure':
      return (
        <p>
          ঠিকানাটি <strong className="font-semibold text-white">http://</strong> দিয়ে খোলা, আর ব্রাউজার শুধু{' '}
          <strong className="font-semibold text-white">https://</strong> সাইট অ্যাপ হিসেবে ইনস্টল করতে দেয়। আসল সাইটে এই বাটন
          চাপলেই ইনস্টল হবে।
        </p>
      )

    case 'done':
    case 'already':
      return <p>{WHERE_TO_FIND[install.platform]}</p>

    case 'ios':
      return <IosSteps install={install} onCopyLink={onCopyLink} />

    case 'open-in-chrome':
      return (
        <p>
          {install.inAppBrowser
            ? 'Facebook, Messenger বা Instagram-এর ভেতর থেকে অ্যাপ ইনস্টল হয় না।'
            : 'এই ব্রাউজার থেকে সরাসরি ইনস্টল হয় না।'}{' '}
          নিচের বাটনে সাইটটি Chrome-এ খুলবে, সেখানে আবার “অ্যাপ ইনস্টল করুন” চাপুন।
        </p>
      )

    case 'desktop-manual':
      return install.browser === 'safari' ? (
        <p>Mac-এর Safari-তে ওপরের মেনু থেকে File → Add to Dock বেছে নিন, তারপর Add।</p>
      ) : (
        <>
          <p>এই ব্রাউজারে অ্যাপ ইনস্টল হয় না। Chrome বা Edge-এ সাইটটি খুলে আবার “অ্যাপ ইনস্টল করুন” চাপুন।</p>
          <CopyLinkButton onClick={onCopyLink} />
        </>
      )
  }
}

/** iPhone: websites can't install themselves, so show the three Safari taps. */
function IosSteps({ install, onCopyLink }: { install: InstallState; onCopyLink: () => void }) {
  if (install.inAppBrowser) {
    return (
      <>
        <p>
          Facebook, Messenger বা Instagram-এর ভেতর থেকে ইনস্টল হয় না। ··· মেনু থেকে “Open in Safari” বা “Open in browser”
          চাপুন, তারপর আবার “অ্যাপ ইনস্টল করুন”।
        </p>
        <CopyLinkButton onClick={onCopyLink} />
      </>
    )
  }
  const strong = 'font-semibold text-white'
  const steps: { icon?: ReactNode; text: ReactNode; hint?: string }[] = [
    {
      icon: <Share className="h-5 w-5" />,
      text: (
        <>
          {install.browser === 'safari' ? 'নিচের' : 'ওপরের'} <strong className={strong}>Share</strong> বাটন চাপুন
        </>
      ),
      hint: install.browser === 'safari' ? 'না দেখলে আগে ··· চাপুন' : undefined,
    },
    {
      icon: <SquarePlus className="h-5 w-5" />,
      text: (
        <>
          <strong className={strong}>Add to Home Screen</strong> চাপুন
        </>
      ),
      hint: 'না দেখলে তালিকাটি ওপরে টানুন',
    },
    {
      text: (
        <>
          ওপরে ডানে <strong className={strong}>Add</strong> চাপুন
        </>
      ),
    },
  ]
  return (
    <>
      <p>Apple ওয়েবসাইট থেকে সরাসরি ইনস্টল করতে দেয় না, তাই তিনটি চাপ লাগে:</p>
      <ol className="rows">
        {steps.map((step, index) => (
          <li key={index} className="flex min-h-[3.25rem] items-center gap-3 px-4 py-2.5">
            <span className="w-4 flex-shrink-0 tabular-nums text-slate-400" aria-hidden="true">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1 leading-snug">
              {step.text}
              {step.hint && <span className="block text-[13px] text-slate-400">{step.hint}</span>}
            </span>
            {step.icon && (
              <span className="flex-shrink-0 text-[#0a7aff]" aria-hidden="true">
                {step.icon}
              </span>
            )}
          </li>
        ))}
      </ol>
    </>
  )
}

function CopyLinkButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn-outline">
      <Copy className="h-4 w-4" aria-hidden="true" />
      সাইটের লিংক কপি করুন
    </button>
  )
}

// ── Download page banner ──────────────────────────────────────────────────────

const BANNER_KEY = 'us_install_banner_hidden_at'
const BANNER_HIDE_MS = 30 * 24 * 60 * 60 * 1000

function bannerHiddenRecently(): boolean {
  try {
    const at = Number(window.localStorage.getItem(BANNER_KEY))
    return Number.isFinite(at) && at > 0 && Date.now() - at < BANNER_HIDE_MS
  } catch {
    return false
  }
}

/** "Get the app" strip on the download page; × hides it for 30 days. */
export function InstallBanner() {
  const { state, open, press, close } = useInstallPress()
  const [hidden, setHidden] = useState(() => typeof window !== 'undefined' && bannerHiddenRecently())
  if (!state.ready || hidden || (state.installed && !open)) return null

  function hide() {
    setHidden(true)
    try {
      window.localStorage.setItem(BANNER_KEY, String(Date.now()))
    } catch {
      // Private mode: it just comes back next visit.
    }
  }

  return (
    <div className="surface-card flex items-center gap-3 py-2.5 pl-4 pr-1.5 sm:gap-4 sm:pl-5 sm:pr-2.5">
      <BrandMark className="h-9 w-9 flex-shrink-0" />
      <p className="min-w-0 flex-1 text-sm leading-snug">
        <span className="font-semibold text-white">UniStream অ্যাপ</span>
        <span className="block text-slate-400 max-[359px]:hidden">হোম স্ক্রিন থেকে এক চাপে খুলুন</span>
      </p>
      <button type="button" onClick={() => void press()} className="btn-secondary btn-sm flex-shrink-0">
        ইনস্টল
      </button>
      <button type="button" onClick={hide} aria-label="অ্যাপ ইনস্টলের প্রস্তাব লুকান" className="btn-icon">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <InstallDialog open={open} onClose={close} />
    </div>
  )
}

// ── Landing page section ──────────────────────────────────────────────────────

export function InstallAppSection() {
  const { state, open, press, close } = useInstallPress()
  if (state.ready && state.installed && !open) return null

  return (
    <section aria-labelledby="app-title" id="app" className="scroll-mt-16 overflow-hidden border-t border-line bg-band">
      <div className="container-page grid items-center gap-10 sm:grid-cols-[minmax(0,1fr)_auto] lg:gap-24">
        <div className="py-12 sm:py-20">
          <h2 id="app-title" className="section-title">
            ফোনে অ্যাপ হিসেবে রাখুন
          </h2>
          <p className="mt-3 max-w-lg text-base leading-relaxed">
            বাটন চাপুন, ফোন জিজ্ঞেস করলে Install চাপুন। Play Store লাগে না, জায়গাও প্রায় নেয় না। এরপর হোম স্ক্রিনের আইকন
            থেকে পুরো স্ক্রিনে খুলবে।
          </p>
          {state.ready && !state.installed && (
            <button type="button" onClick={() => void press()} className="btn-primary mt-6 max-sm:w-full">
              <Download className="h-4 w-4" aria-hidden="true" />
              অ্যাপ ইনস্টল করুন
            </button>
          )}
          <InstallDialog open={open} onClose={close} />
        </div>
        {/* The real app on a phone; phones already are one, so not there. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/screens/download-phone.webp"
          width={780}
          height={1400}
          loading="lazy"
          decoding="async"
          alt=""
          className="mr-0 hidden h-auto w-[17rem] self-end rounded-t-[1.75rem] border-x-[6px] border-t-[6px] border-[#1b211e] object-cover object-top sm:mt-14 sm:block lg:mr-16"
          style={{ aspectRatio: '780 / 1180' }}
        />
      </div>
    </section>
  )
}
