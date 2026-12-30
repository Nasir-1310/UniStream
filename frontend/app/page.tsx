'use client'
// frontend/app/page.tsx
//
// Home page: the picture slider, sign in / open an account, what can be
// downloaded, the prices, the app, the usual questions and who runs the
// site. Signed-in visitors are sent straight to /download unless they
// followed an in-page link (e.g. /#faq from the footer).

import { useEffect, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { ContactSection } from '@/components/ContactCard'
import { InstallAppSection } from '@/components/InstallApp'
import { TutorialButton } from '@/components/TutorialDialog'
import { AuthCard, type AuthTab } from '@/components/home/AuthCard'
import { FaqSection } from '@/components/home/Faq'
import { FoundersSection } from '@/components/home/Founders'
import { HeroSlider } from '@/components/home/HeroSlider'
import { PricingSection } from '@/components/home/Pricing'
import { PlatformIcon } from '@/components/ui'
import { useSession } from '@/lib/auth'
import { creditsBn, takaOf, useCreditRules, type CreditRules } from '@/lib/credits'
import { warmBackend } from '@/lib/server'
import { SIGN_IN_TUTORIAL } from '@/lib/tutorials'
import type { Platform } from '@/lib/validation'

// ── URL hash as an external store ─────────────────────────────────────────────
// Read through useSyncExternalStore so the server render ('') and the browser
// agree during hydration, then the real hash takes over.

function subscribeHash(callback: () => void): () => void {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}
const getHash = () => window.location.hash
const getServerHash = () => ''

export default function HomePage() {
  const router = useRouter()
  const { user, loading } = useSession()
  const rules = useCreditRules()
  const hash = useSyncExternalStore(subscribeHash, getHash, getServerHash)
  const [tabChoice, setTabChoice] = useState<AuthTab | null>(null)
  const [loginValue, setLoginValue] = useState('')
  const tab: AuthTab = tabChoice ?? (hash === '#request' ? 'request' : 'signin')

  // Start waking the free-tier backend right away, so its ~50 s cold start
  // overlaps with the visitor reading and typing instead of their first submit.
  useEffect(() => {
    warmBackend()
  }, [])

  // Signed-in visitors belong on the downloader, unless they came for a section.
  const redirecting = !loading && Boolean(user) && !hash
  useEffect(() => {
    if (redirecting) router.replace('/download')
  }, [redirecting, router])

  /** Switch the auth card's tab, scroll it into view and move focus to the tab. */
  function openAuth(next: AuthTab, prefillLogin?: string) {
    setTabChoice(next)
    if (prefillLogin !== undefined) setLoginValue(prefillLogin)
    const card = document.getElementById('auth')
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    card?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    window.requestAnimationFrame(() => {
      document.getElementById(`auth-tab-${next}`)?.focus({ preventScroll: true })
    })
  }

  return (
    <div className="min-h-svh flex flex-col">
      <Navbar />

      <main id="main" className="flex-1">
        <HeroSlider rules={rules} onOpenAuth={openAuth} />

        <section aria-labelledby="start-title" className="container-page section-y">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-20">
            <div className="lg:pt-3">
              <h2 id="start-title" className="section-title">
                আপনার Account দিয়ে শুরু করুন
              </h2>
              <p className="mt-3 max-w-lg text-base leading-relaxed">
                Sign in করে Video বা Post-এর Link দিন, পছন্দের Quality নির্বাচন করুন এবং File সরাসরি আপনার ডিভাইসে Save করুন।
              </p>
              <div className="mt-6">
                <TutorialButton tutorial={SIGN_IN_TUTORIAL} label="How it works" className="btn-secondary" />
              </div>
              <Facts rules={rules} />
            </div>

            <div id="auth" className="relative scroll-mt-20">
              {/* Target for /#request links (that hash also opens the new account tab). */}
              <span id="request" className="absolute top-0 scroll-mt-20" aria-hidden="true" />
              <AuthCard
                tab={tab}
                onTabChange={setTabChoice}
                loginValue={loginValue}
                onLoginValueChange={setLoginValue}
                user={user}
                redirecting={redirecting}
                onOpenAuth={openAuth}
              />
            </div>
          </div>
        </section>

        <PreviewSection />
        <PlatformsSection />
        {rules.enabled && <PricingSection rules={rules} />}
        <InstallAppSection />
        <FaqSection rules={rules} onOpenAuth={openAuth} />
        <FoundersSection />
        <ContactSection />
      </main>

      <Footer />
    </div>
  )
}

/** The three things people ask first. */
function Facts({ rules }: { rules: CreditRules }) {
  const facts: [string, string][] = rules.enabled
    ? [
        ['Welcome Credit', `${creditsBn(rules.free_credits)} Free`],
        ['bKash Recharge', `${takaOf(rules, rules.credits_per_taka * rules.min_topup_taka)} = ${creditsBn(rules.credits_per_taka * rules.min_topup_taka)}`],
        ['অভিজ্ঞতা', 'সম্পূর্ণ বিজ্ঞাপনমুক্ত'],
      ]
    : [
        ['মূল্য', 'Free'],
        ['অভিজ্ঞতা', 'সম্পূর্ণ বিজ্ঞাপনমুক্ত'],
      ]
  return (
    <dl className="mt-9 max-w-lg text-[15px] sm:mt-12">
      {facts.map(([term, text]) => (
        <div key={term} className="flex justify-between gap-6 border-t border-line py-3">
          <dt className="text-slate-400">{term}</dt>
          <dd className="text-right font-medium text-white">{text}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The real download page (public/screens, made with a video of our own). */
function PreviewSection() {
  return (
    <section aria-labelledby="preview-title" className="border-t border-line bg-band">
      <div className="container-page section-y">
        <h2 id="preview-title" className="section-title">
          সব Quality এক তালিকায়
        </h2>
        <p className="mt-3 max-w-xl text-base leading-relaxed">
          প্রতিটি Video-র সব Quality এবং File Size একসাথে দেখুন। প্রয়োজন অনুযায়ী একটি নির্বাচন করে Download করুন।
        </p>
        <picture>
          <source media="(max-width: 639px)" srcSet="/screens/download-phone.webp" width={780} height={1400} />
          {/* A plain <img>: the picture differs by screen, and the file is already small. */}
          <img
            src="/screens/download-wide.webp"
            width={2160}
            height={1290}
            loading="lazy"
            decoding="async"
            alt="Download পেজে একটি Video-র সব Quality এবং File Size-এর তালিকা"
            className="mt-7 block h-auto w-full rounded-3xl border border-line sm:mt-9"
          />
        </picture>
      </div>
    </section>
  )
}

const SITES: { platform: Platform; name: string; video: string; photo: string | null }[] = [
  { platform: 'youtube', name: 'YouTube', video: 'Video ও Shorts, 4K পর্যন্ত', photo: null },
  { platform: 'facebook', name: 'Facebook', video: 'Video ও Reels', photo: 'Post ও Album' },
  { platform: 'instagram', name: 'Instagram', video: 'Reels ও Video', photo: 'শীঘ্রই আসছে' },
]

function PlatformsSection() {
  return (
    <section id="platforms" aria-labelledby="platforms-title" className="scroll-mt-16 border-t border-line">
      <div className="container-page section-y">
        <h2 id="platforms-title" className="section-title">
          Supported Platforms
        </h2>
        <table className="table-plain mt-6">
          <thead className="max-sm:sr-only">
            <tr>
              <th scope="col">Platform</th>
              <th scope="col">Video / MP3</th>
              <th scope="col">Photo / ZIP / PDF</th>
            </tr>
          </thead>
          <tbody>
            {SITES.map(({ platform, name, video, photo }) => (
              <tr key={platform} className="max-sm:grid max-sm:gap-1 max-sm:border-t max-sm:border-line max-sm:py-4 max-sm:[&>td]:border-0 max-sm:[&>td]:p-0">
                <th scope="row" className="!text-base !font-semibold !text-white max-sm:!p-0 sm:border-t sm:border-line sm:!py-4">
                  <span className="inline-flex items-center gap-2.5">
                    <PlatformIcon platform={platform} className="h-5 w-5" />
                    {name}
                  </span>
                </th>
                <td className="sm:!py-4">
                  <span className="text-slate-400 sm:hidden">Video: </span>
                  {video}
                </td>
                <td className={`sm:!py-4 ${photo ? '' : 'max-sm:hidden'}`}>
                  <span className="text-slate-400 sm:hidden">Photo: </span>
                  {photo ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-5 text-sm leading-relaxed text-slate-400">
          শুধু Public Content Download করা যায়। Private, Members-only এবং বয়সসীমাযুক্ত Video সমর্থিত নয়। বড় Post বা
          Album-এর ক্ষেত্রে Facebook সীমিত সংখ্যক ছবি দিতে পারে; কতটি পাওয়া গেছে তা Download-এর আগেই দেখানো হয়।
        </p>
      </div>
    </section>
  )
}
