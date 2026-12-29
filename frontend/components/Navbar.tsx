'use client'
// components/Navbar.tsx
//
// Sticky top bar used on every user-facing page. Reads the session itself,
// so pages just render <Navbar />: signed-in users see their pages, the
// credits they have left and an account menu; visitors see the home page's
// sections (where there is room) and "Sign in". Both can install the app.

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { AlertTriangle, ChevronDown, Coins, Download, LogOut, UserCircle } from 'lucide-react'
import { BrandLockup } from '@/components/Brand'
import { InstallButton } from '@/components/InstallApp'
import { useSession } from '@/lib/auth'
import type { PublicUser, Usage } from '@/lib/api'
import { creditsBn } from '@/lib/credits'
import { formatNumber, formatPhone, formatTime, initials } from '@/lib/format'

export interface NavbarProps {
  /** Show the session controls (usage pill, account menu / Sign in). Default true. */
  showAuth?: boolean
  /** Extra controls on the right, before the session controls (e.g. admin actions). */
  rightSlot?: ReactNode
  /** Where the logo links; default "/download" when signed in, else "/". */
  homeHref?: string
}

const HOME_SECTIONS = [
  { href: '/#price', label: 'দাম' },
  { href: '/#faq', label: 'প্রশ্নোত্তর' },
  { href: '/#contact', label: 'যোগাযোগ' },
]

/** Where a signed-in user goes. */
const APP_PAGES = [
  { href: '/download', label: 'ডাউনলোড' },
  { href: '/credits', label: 'ক্রেডিট' },
  { href: '/account', label: 'অ্যাকাউন্ট' },
]

export default function Navbar({ showAuth = true, rightSlot, homeHref }: NavbarProps) {
  const { user, loading, signOut } = useSession()
  const pathname = usePathname()
  const links = user ? APP_PAGES.filter(({ href }) => href !== '/credits' || user.credits) : HOME_SECTIONS

  return (
    <header className="site-header">
      <div className="container-page flex h-[var(--header-height)] items-center justify-between gap-3 sm:gap-6">
        <Link
          href={homeHref ?? (user ? '/download' : '/')}
          className="-my-2 flex flex-shrink-0 items-center rounded-lg py-2"
          aria-label="UniStream Downloader হোম"
        >
          <BrandLockup hideWordmarkBelow360 />
        </Link>

        {showAuth && !loading && (
          <nav aria-label="প্রধান মেনু" className="mr-auto hidden items-center md:flex">
            {links.map(({ href, label }) => {
              const here = pathname === href
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={here ? 'page' : undefined}
                  className={`inline-flex h-10 items-center rounded-lg px-3 text-[15px] transition-colors hover:text-white ${
                    here ? 'font-medium text-white' : 'text-slate-400'
                  }`}
                >
                  {label}
                </Link>
              )
            })}
          </nav>
        )}

        <div className="flex min-w-0 items-center gap-2">
          {rightSlot}
          {showAuth &&
            (loading ? (
              <div className="h-9 w-24 rounded-lg shimmer" aria-hidden="true" />
            ) : user ? (
              <>
                <InstallButton className="btn-ghost max-md:hidden" label="অ্যাপ ইনস্টল" />
                {user.credits ? <CreditsLink balance={user.credits.balance} /> : <UsageLink usage={user.usage} />}
                <AccountMenu user={user} onSignOut={signOut} />
              </>
            ) : (
              <>
                <InstallButton className="btn-outline whitespace-nowrap" label="অ্যাপ ইনস্টল" shortLabel="অ্যাপ" />
                <Link href="/#auth" className="btn-primary btn-sm whitespace-nowrap">
                  সাইন ইন
                </Link>
              </>
            ))}
        </div>
      </div>
    </header>
  )
}

// ── What is left ──────────────────────────────────────────────────────────────

const LEFT = 'inline-flex h-10 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-line px-3 text-sm tabular-nums hover:border-slate-600 transition-colors'

function CreditsLink({ balance }: { balance: number }) {
  return (
    <Link href="/credits" className={LEFT} aria-label={`${creditsBn(balance)} আছে। ক্রেডিট পেজ খুলুন।`}>
      <span className="font-semibold text-white">{formatNumber(balance)}</span>
      <span className="text-slate-400">ক্রেডিট</span>
    </Link>
  )
}

/** With credits off: the downloads left today. */
function UsageLink({ usage }: { usage: Usage | undefined }) {
  if (!usage || usage.limit === null) return null
  const remaining = Math.max(0, usage.remaining ?? usage.limit - usage.used)
  const description = `আজ ${usage.limit}টির মধ্যে ${remaining}টি ডাউনলোড বাকি। নতুন করে শুরু হবে ${formatTime(usage.resets_at, usage.timezone)}-এ।`
  return (
    <Link href="/account" title={description} aria-label={`${description} অ্যাকাউন্ট খুলুন।`} className={LEFT}>
      <span className="font-semibold text-white">
        {remaining}/{usage.limit}
      </span>
      <span className="text-slate-400">বাকি</span>
    </Link>
  )
}

// ── Account menu ──────────────────────────────────────────────────────────────

function menuItems(menu: HTMLElement | null): HTMLElement[] {
  return Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
}

function AccountMenu({ user, onSignOut }: { user: PublicUser; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const displayName = user.name || user.email || formatPhone(user.phone) || 'অ্যাকাউন্ট'

  // While open: close on outside press, and move focus into the menu.
  useEffect(() => {
    if (!open) return
    menuItems(menuRef.current)[0]?.focus()
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapperRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) buttonRef.current?.focus()
  }

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = menuItems(menuRef.current)
    const index = list.indexOf(document.activeElement as HTMLElement)
    switch (event.key) {
      case 'Escape':
        event.preventDefault()
        close(true)
        break
      case 'ArrowDown':
        event.preventDefault()
        list[(index + 1) % list.length]?.focus()
        break
      case 'ArrowUp':
        event.preventDefault()
        list[(index - 1 + list.length) % list.length]?.focus()
        break
      case 'Home':
        event.preventDefault()
        list[0]?.focus()
        break
      case 'End':
        event.preventDefault()
        list[list.length - 1]?.focus()
        break
      case 'Tab':
        close(false)
        break
    }
  }

  const itemClass =
    'flex w-full items-center gap-3 px-3 h-11 rounded-lg text-sm text-slate-200 hover:bg-slate-900 focus:bg-slate-900 outline-none transition-colors'

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(o => !o)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${displayName}-এর অ্যাকাউন্ট মেনু`}
        className="flex h-10 items-center gap-1 rounded-xl px-1 transition-colors hover:bg-slate-900"
      >
        <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold text-slate-200">
          {initials(user.name || user.email)}
          {user.temp_password && (
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-page" aria-hidden="true" />
          )}
        </span>
        <ChevronDown className={`hidden sm:block w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="অ্যাকাউন্ট"
          onKeyDown={onMenuKeyDown}
          className="ui-menu absolute right-0 mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-2xl border border-line bg-raised p-1.5 shadow-pop z-40"
        >
          <div className="px-3 pt-2 pb-2.5 mb-1 border-b border-line">
            <p className="text-sm font-semibold text-white truncate">{user.name || 'অ্যাকাউন্ট'}</p>
            <p className="text-xs text-slate-500 truncate">{user.email || formatPhone(user.phone)}</p>
          </div>

          {user.temp_password && (
            <Link
              href="/account#password"
              role="menuitem"
              tabIndex={-1}
              onClick={() => setOpen(false)}
              className="flex items-start gap-2.5 mx-0.5 mb-1 px-3 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200 outline-none focus:ring-2 focus:ring-amber-400/50"
            >
              <AlertTriangle className="w-4 h-4 mt-px flex-shrink-0 text-amber-400" aria-hidden="true" />
              <span>আপনি অস্থায়ী পাসওয়ার্ড ব্যবহার করছেন। এখনই বদলে নিন।</span>
            </Link>
          )}

          <Link href="/download" role="menuitem" tabIndex={-1} onClick={() => setOpen(false)} className={itemClass}>
            <Download className="w-4 h-4 text-slate-400" aria-hidden="true" />
            ভিডিও ও ছবি ডাউনলোড
          </Link>
          {user.credits && (
            <Link href="/credits" role="menuitem" tabIndex={-1} onClick={() => setOpen(false)} className={itemClass}>
              <Coins className="w-4 h-4 text-slate-400" aria-hidden="true" />
              ক্রেডিট ও টপ-আপ
            </Link>
          )}
          <Link href="/account" role="menuitem" tabIndex={-1} onClick={() => setOpen(false)} className={itemClass}>
            <UserCircle className="w-4 h-4 text-slate-400" aria-hidden="true" />
            অ্যাকাউন্ট
          </Link>
          <div className="my-1 border-t border-line" role="separator" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              setOpen(false)
              onSignOut()
            }}
            className={`${itemClass} text-red-300 hover:text-red-200`}
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            সাইন আউট
          </button>
        </div>
      )}
    </div>
  )
}
