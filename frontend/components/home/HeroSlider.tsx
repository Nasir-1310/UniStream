'use client'
// components/home/HeroSlider.tsx
//
// The picture slider at the top of the home page: videos, photos, the app and
// the prices. It moves on by itself (the line under the current label fills
// up; its animation's end is the timer), waits while someone reads or tabs
// through it, and stands still for visitors who asked for less motion. Every
// picture exists twice: wide with an empty left side for the text, and
// square for phones and tablets (public/slides).

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type TouchEvent } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import type { AuthTab } from '@/components/home/AuthCard'
import { InstallButton } from '@/components/InstallApp'
import { creditsBn, takaOf, type CreditRules } from '@/lib/credits'
import { useInstallState } from '@/lib/pwa'

interface Slide {
  /** Also the pictures' name: public/slides/<id>-wide.webp and <id>-square.webp. */
  id: 'video' | 'photos' | 'app' | 'credits'
  label: string
  title: string
  text: string
  /** What the picture shows. */
  alt: string
  /** The picture's own background, until it has loaded. */
  tone: string
  actions: ReactNode
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
function subscribeMotion(callback: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

const SWIPE_PX = 40
const ARROW = 'btn-icon ml-1 border border-slate-700 !bg-page hover:border-slate-600 max-lg:hidden'

export function HeroSlider({ rules, onOpenAuth }: { rules: CreditRules; onOpenAuth: (tab: AuthTab) => void }) {
  const { installed } = useInstallState()
  const still = useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCED_MOTION).matches, () => false)
  const root = useRef<HTMLElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [reading, setReading] = useState(false) // pointer on the text or the controls
  const [focused, setFocused] = useState(false)
  const [onScreen, setOnScreen] = useState(true)
  const [loadAll, setLoadAll] = useState(false)

  const slides = slidesFor(rules, installed, onOpenAuth)
  const current = Math.min(index, slides.length - 1)
  const auto = playing && !still
  const go = (next: number) => setIndex((next + slides.length) % slides.length)

  // The first picture gets the connection to itself.
  useEffect(() => {
    const timer = window.setTimeout(() => setLoadAll(true), 1200)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.3 })
    if (root.current) observer.observe(root.current)
    return () => observer.disconnect()
  }, [])

  function onTouchEnd(event: TouchEvent) {
    const from = touch.current
    touch.current = null
    if (!from) return
    const dx = event.changedTouches[0].clientX - from.x
    const dy = event.changedTouches[0].clientY - from.y
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) go(current + (dx < 0 ? 1 : -1))
  }

  const hold = {
    onPointerEnter: (event: { pointerType: string }) => event.pointerType === 'mouse' && setReading(true),
    onPointerLeave: () => setReading(false),
  }

  return (
    <section
      ref={root}
      aria-roledescription="carousel"
      aria-label="UniStream-এর সুবিধাসমূহ"
      // Sideways swipes are ours: without this the browser may go back a page.
      className="relative touch-pan-y touch-pinch-zoom overflow-hidden border-b border-line"
      onTouchStart={event => {
        touch.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null
      }}
      onTouchEnd={onTouchEnd}
      onFocus={event => root.current?.contains(event.target) && setFocused(event.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
      onKeyDown={event => {
        if (!root.current?.contains(event.target as Node)) return // a dialog opened from here
        if (event.key === 'ArrowRight') go(current + 1)
        if (event.key === 'ArrowLeft') go(current - 1)
      }}
    >
      <div className="grid" aria-live={auto ? 'off' : 'polite'}>
        {slides.map((slide, i) => {
          const Title = i === 0 ? 'h1' : 'h2'
          return (
            <div
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${slides.length}`}
              data-active={i === current}
              className="slide flex flex-col-reverse justify-end bg-page sm:grid sm:min-h-[27rem] sm:grid-cols-2 lg:flex lg:h-[clamp(28rem,min(42vw,100svh-5.5rem),56rem)] lg:flex-row lg:items-center lg:justify-start"
            >
              <div className="container-page relative z-10 pb-5 pt-6 sm:self-center sm:pb-24 sm:pt-10 lg:pb-20 lg:pt-6">
                <div className="slide-text lg:w-[23.5rem] xl:w-[31rem] 2xl:w-[33rem]" {...hold}>
                  <Title
                    className="text-[clamp(1.75rem,1.3rem+2vw,2.125rem)] font-semibold text-white sm:max-lg:text-[1.75rem] xl:text-[2.75rem] 2xl:text-[3.25rem]"
                    style={{ textWrap: 'balance' }}
                  >
                    {slide.title}
                  </Title>
                  <p className="mt-3 text-base leading-relaxed text-slate-200 sm:mt-4 xl:text-lg">{slide.text}</p>
                  <div className="mt-5 flex flex-wrap items-center gap-2.5 sm:mt-7">{slide.actions}</div>
                </div>
              </div>
              <div
                className="relative aspect-[5/4] w-full overflow-hidden sm:aspect-auto sm:h-full lg:absolute lg:inset-0"
                style={{ backgroundColor: slide.tone }}
              >
                {(i === 0 || i === current || loadAll) && (
                  <picture>
                    <source media="(min-width: 1024px)" srcSet={`/slides/${slide.id}-wide.webp`} width={2400} height={1000} />
                    <img
                      src={`/slides/${slide.id}-square.webp`}
                      width={1200}
                      height={1200}
                      alt={slide.alt}
                      decoding="async"
                      fetchPriority={i === 0 ? 'high' : 'low'}
                      draggable={false}
                      className="slide-picture absolute inset-0 h-full w-full object-cover lg:object-right"
                    />
                  </picture>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="z-10 sm:pointer-events-none sm:absolute sm:inset-x-0 sm:bottom-3 lg:bottom-5">
        <div className="container-page">
          <div
            role="group"
            aria-label="স্লাইড পরিবর্তন করুন"
            className="flex items-center gap-1 pb-3 sm:pointer-events-auto sm:w-[calc(50%-1.5rem)] sm:pb-0 lg:w-[25rem] xl:w-[31rem]"
            {...hold}
          >
            <div className="mr-1 flex min-w-0 flex-1 gap-2 sm:gap-3">
              {slides.map((slide, i) => (
                <button
                  key={slide.id}
                  type="button"
                  aria-current={i === current}
                  onClick={() => go(i)}
                  className={`group flex h-12 min-w-0 flex-1 flex-col justify-center gap-1.5 text-left text-sm transition-colors hover:text-white ${
                    i === current ? 'font-semibold text-white' : 'text-slate-300'
                  }`}
                >
                  <span className="block h-0.5 w-full overflow-hidden rounded-full bg-white/20 transition-colors group-hover:bg-white/30">
                    {i === current && (
                      <span
                        key={`${current}-${auto}`}
                        className={`block h-full bg-indigo-500 ${auto ? 'slide-wait' : ''}`}
                        style={auto && (reading || focused || !onScreen) ? { animationPlayState: 'paused' } : undefined}
                        onAnimationEnd={() => go(current + 1)}
                      />
                    )}
                  </span>
                  {slide.label}
                </button>
              ))}
            </div>
            {!still && (
              <button type="button" className="btn-icon" onClick={() => setPlaying(!playing)} aria-label={playing ? 'স্লাইড থামান' : 'স্লাইড চালু করুন'}>
                {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              </button>
            )}
            <button type="button" className={ARROW} onClick={() => go(current - 1)} aria-label="আগের স্লাইড">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button type="button" className={ARROW} onClick={() => go(current + 1)} aria-label="পরের স্লাইড">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

function slidesFor(rules: CreditRules, installed: boolean, onOpenAuth: (tab: AuthTab) => void): Slide[] {
  const openAccount = (label: string) => (
    <button type="button" onClick={() => onOpenAuth('request')} className="btn-primary">
      {label}
    </button>
  )
  const slides: Slide[] = [
    {
      id: 'video',
      label: 'Video',
      title: 'YouTube, Facebook ও Instagram থেকে Video ও Photo Download',
      text: 'Link Paste করে পছন্দের Quality নির্বাচন করুন। 4K পর্যন্ত Video এবং MP3 Audio, সবকিছু এক জায়গায়।',
      alt: 'ল্যাপটপ এবং ফোনে UniStream-এর Download পেজ খোলা',
      tone: '#e4e7e2',
      actions: (
        <>
          {openAccount('Create Account')}
          <button type="button" onClick={() => onOpenAuth('signin')} className="btn-secondary">
            Sign in
          </button>
        </>
      ),
    },
    {
      id: 'photos',
      label: 'Photo',
      title: 'সম্পূর্ণ Facebook Album, এক Download-এ',
      text: 'Facebook Post বা Album-এর Link দিন, প্রয়োজনীয় ছবি নির্বাচন করুন এবং আলাদা File, ZIP অথবা PDF হিসেবে Save করুন।',
      alt: 'ফোনে 9টি ছবি বাছাই করা, চারপাশে সেই ছবিগুলোর প্রিন্ট',
      tone: '#e2e7e3',
      actions: (
        <>
          {openAccount('Get Started')}
          <a href="#platforms" className="btn-secondary">
            Supported Platforms
          </a>
        </>
      ),
    },
  ]
  if (!installed) {
    slides.push({
      id: 'app',
      label: 'App',
      title: 'UniStream এখন আপনার ফোনে App হিসেবে',
      text: 'এক ক্লিকে Install করুন এবং হোম স্ক্রিন থেকে সরাসরি ব্যবহার করুন। Play Store-এর প্রয়োজন নেই।',
      alt: 'ফোনের হোম স্ক্রিনে UniStream আইকন, পাশে বড় করে সেই আইকন',
      tone: '#dfe5e8',
      actions: <InstallButton />,
    })
  }
  if (rules.enabled) {
    const topup = rules.credits_per_taka * rules.min_topup_taka
    const free = rules.free_credits > 0
    slides.push({
      id: 'credits',
      label: 'Credit',
      title: `মাত্র ${takaOf(rules, topup)}-এ ${creditsBn(topup)}`,
      text: `bKash Send Money-তে সহজ Recharge। ${rules.video_minutes} মিনিটের Video ${creditsBn(rules.video_credits)}, ${rules.photo_pages}টি ছবি ${creditsBn(rules.photo_credits)}।${free ? ` নতুন Account-এ ${creditsBn(rules.free_credits)} Free।` : ''}`,
      alt: 'ফোনে Credit পেজ, পাশে UniStream-এর চিহ্ন দেওয়া সোনালি কয়েন',
      tone: '#e6e4e0',
      actions: (
        <>
          {openAccount(free ? 'Get Free Credit' : 'Create Account')}
          <a href="#price" className="btn-secondary">
            View Pricing
          </a>
        </>
      ),
    })
  }
  return slides
}
