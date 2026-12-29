'use client'
// components/admin/AdminShell.tsx
//
// Dashboard frame: top bar, section navigation (sidebar from lg, bottom tab
// bar on phones and tablets), the recovery-mode warning, the shared dialogs,
// and the AdminContext every section reads. Sections mount on first visit and
// then stay mounted (hidden) so their filters and page survive switching back
// and forth.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Ellipsis, History, LayoutDashboard, MessageSquare, RefreshCw, Server, Settings, Users, Wallet, type LucideIcon } from 'lucide-react'
import Navbar from '@/components/Navbar'
import { Alert, Spinner, useToast } from '@/components/ui'
import { adminOverview, apiErrorMessage, type AdminSession, type AdminUser } from '@/lib/api'
import { adminCredits } from '@/lib/credits'
import {
  AdminContext,
  SECTION_IDS,
  type AdminContextValue,
  type CredentialsEntry,
  type NavigationIntent,
  type Revisions,
  type Scope,
  type SectionId,
  type UserTab,
} from './AdminContext'
import { ActionMenu } from './ActionMenu'
import { AddUserModal } from './AddUserModal'
import { CredentialsModal } from './CredentialsModal'
import { isAdminSessionEnded, useAdminQuery } from './hooks'
import { FeedbackSection } from './FeedbackSection'
import { LogsSection } from './LogsSection'
import { OverviewSection } from './OverviewSection'
import { Waiting } from './parts'
import { PaymentsSection } from './PaymentsSection'
import { SettingsSection } from './SettingsSection'
import { SystemSection } from './SystemSection'
import { UserEditModal } from './UserEditModal'
import { UsersSection } from './UsersSection'

interface NavItem {
  id: SectionId
  label: string
  /** Label in the phone tab bar; without one the section is under "More" there. */
  short?: string
  icon: LucideIcon
}

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', short: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users', short: 'Users', icon: Users },
  { id: 'payments', label: 'Payments', short: 'Payments', icon: Wallet },
  { id: 'logs', label: 'Download history', short: 'History', icon: History },
  { id: 'feedback', label: 'Feedback', icon: MessageSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'system', label: 'System', icon: Server },
]
const TABS = NAV.filter(item => item.short)
const MORE = NAV.filter(item => !item.short)

function sectionFromHash(hash: string): SectionId | null {
  const id = hash.replace(/^#/, '') as SectionId
  return SECTION_IDS.includes(id) ? id : null
}

/** Refresh the overview (pending count, charts) this often while the tab is visible. */
const OVERVIEW_POLL_MS = 60_000

export function AdminShell({
  session,
  recoveryMode,
  onSignOut,
}: {
  session: AdminSession
  recoveryMode: boolean
  onSignOut: () => void
}) {
  const toast = useToast()
  const [section, setSection] = useState<SectionId>(() => sectionFromHash(window.location.hash) ?? 'overview')
  const [visited, setVisited] = useState<SectionId[]>(() => [sectionFromHash(window.location.hash) ?? 'overview'])
  // A new number remounts the section, so it starts from the intent.
  const [intent, setIntent] = useState<{ count: Record<NavigationIntent['section'], number>; value: NavigationIntent | null }>({
    count: { users: 0, payments: 0, logs: 0 },
    value: null,
  })
  const [revisions, setRevisions] = useState<Revisions>({ users: 0, credits: 0, logs: 0, settings: 0, system: 0 })
  const [credentials, setCredentials] = useState<CredentialsEntry[] | null>(null)
  const [editing, setEditing] = useState<{ user: AdminUser; tab: UserTab } | null>(null)
  const [adding, setAdding] = useState(false)

  // A 401 has already ended the session in lib/api; AdminApp shows the sign-in screen.
  const handleAuthError = isAdminSessionEnded

  const reportError = useCallback(
    (err: unknown, title = 'Something went wrong') => {
      if (isAdminSessionEnded(err)) return
      toast.error(title, { description: apiErrorMessage(err) })
    },
    [toast],
  )

  const invalidate = useCallback((...scopes: Scope[]) => {
    setRevisions(current => {
      const next = { ...current }
      for (const scope of scopes) next[scope] += 1
      return next
    })
  }, [])

  const show = useCallback((id: SectionId) => {
    setSection(id)
    setVisited(current => (current.includes(id) ? current : [...current, id]))
  }, [])

  const navigate = useCallback(
    (id: SectionId, nextIntent?: NavigationIntent) => {
      if (nextIntent) {
        const { section: target } = nextIntent
        setIntent(({ count }) => ({ count: { ...count, [target]: count[target] + 1 }, value: nextIntent }))
      }
      show(id)
      if (window.location.hash !== `#${id}`) window.history.pushState(null, '', `#${id}`)
      window.scrollTo({ top: 0 })
      // Move focus to the new section's heading for keyboard and screen-reader users.
      window.requestAnimationFrame(() => document.getElementById(`admin-h-${id}`)?.focus({ preventScroll: true }))
    },
    [show],
  )

  // Back/forward between sections. Other hashes (the skip link's #main) are ignored.
  useEffect(() => {
    const onHistory = () => {
      const id = sectionFromHash(window.location.hash)
      if (id) show(id)
    }
    window.addEventListener('popstate', onHistory)
    window.addEventListener('hashchange', onHistory)
    return () => {
      window.removeEventListener('popstate', onHistory)
      window.removeEventListener('hashchange', onHistory)
    }
  }, [show])

  const presentCredentials = useCallback(
    (entries: CredentialsEntry[], successTitle: string) => {
      const manual = entries.filter(entry => !entry.credentials.emailed)
      if (manual.length) {
        // Two approvals can finish while the dialog is open: keep every password
        // on screen (a later result for the same user replaces the earlier one).
        setCredentials(current => {
          if (!current) return entries
          const ids = new Set(entries.map(entry => entry.user.id))
          return [...current.filter(entry => !ids.has(entry.user.id)), ...entries]
        })
        return
      }
      const emailed = entries.filter(entry => entry.credentials.emailed)
      toast.success(successTitle, {
        description:
          emailed.length === 1
            ? `Password emailed to ${emailed[0].user.email ?? 'the user'}.`
            : emailed.length > 1
            ? `${emailed.length} passwords emailed.`
            : undefined,
      })
    },
    [toast],
  )

  // ── Overview: counts for the nav badges, settings and system status ──────────
  const overviewQuery = useAdminQuery(
    `overview|${revisions.users}|${revisions.logs}|${revisions.settings}|${revisions.system}`,
    adminOverview,
  )
  const creditsQuery = useAdminQuery(
    `credits|${revisions.credits}|${revisions.users}|${revisions.logs}|${revisions.settings}`,
    adminCredits,
  )
  const { reload: reloadOverview } = overviewQuery
  const { reload: reloadCredits } = creditsQuery
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      reloadOverview()
      reloadCredits()
    }, OVERVIEW_POLL_MS)
    return () => window.clearInterval(timer)
  }, [reloadOverview, reloadCredits])

  const overview = overviewQuery.data ?? null
  const credits = creditsQuery.data ?? null
  const waiting: Partial<Record<SectionId, { count: number; what: string }>> = {
    users: { count: overview?.users.pending ?? 0, what: 'access requests waiting' },
    payments: { count: credits?.totals.pending_topups ?? 0, what: 'payments waiting' },
  }

  const refreshAll = () => invalidate('users', 'credits', 'logs', 'settings', 'system')
  const refreshing = overviewQuery.loading && overview !== null

  const context = useMemo<AdminContextValue>(
    () => ({
      session,
      recoveryMode,
      signOut: onSignOut,
      handleAuthError,
      reportError,
      revisions,
      invalidate,
      overview,
      credits,
      creditsOn: credits?.rules.enabled ?? true,
      navigate,
      presentCredentials,
      editUser: (user, tab = 'details') => setEditing({ user, tab }),
      addUser: () => setAdding(true),
    }),
    [session, recoveryMode, onSignOut, handleAuthError, reportError, revisions, invalidate, overview, credits, navigate, presentCredentials],
  )

  const sections: Record<SectionId, ReactNode> = {
    overview: <OverviewSection query={overviewQuery} />,
    users: (
      <UsersSection
        key={`users-${intent.count.users}`}
        intent={intent.value?.section === 'users' ? intent.value : undefined}
      />
    ),
    payments: (
      <PaymentsSection
        key={`payments-${intent.count.payments}`}
        intent={intent.value?.section === 'payments' ? intent.value : undefined}
      />
    ),
    logs: <LogsSection key={`logs-${intent.count.logs}`} intent={intent.value?.section === 'logs' ? intent.value : undefined} />,
    feedback: <FeedbackSection />,
    settings: <SettingsSection />,
    system: <SystemSection />,
  }

  return (
    <AdminContext.Provider value={context}>
      <div className="min-h-svh flex flex-col">
        <Navbar
          showAuth={false}
          homeHref="/"
          rightSlot={
            <>
              <span className="mr-1 hidden max-w-[11rem] truncate text-sm text-slate-400 sm:block" title={`Signed in as ${session.username}`}>
                <span className="sr-only">Signed in as </span>
                {session.username}
              </span>
              <button
                type="button"
                onClick={refreshAll}
                disabled={refreshing}
                className="btn-icon"
                aria-label="Refresh all data"
                title="Refresh all data"
              >
                {refreshing ? <Spinner size="sm" label={null} /> : <RefreshCw className="w-4 h-4" aria-hidden="true" />}
              </button>
              <button type="button" onClick={onSignOut} className="btn-outline">
                Sign out
              </button>
            </>
          }
        />

        <div className="flex-1 container-page lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
          {/* Sidebar (lg+) */}
          <aside className="hidden lg:block">
            <nav aria-label="Admin sections" className="sticky top-[var(--header-height)] -ml-3 pb-6 pt-7">
              <ul className="space-y-0.5">
                {NAV.map(item => {
                  const active = item.id === section
                  const queue = waiting[item.id]
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        onClick={event => {
                          event.preventDefault()
                          navigate(item.id)
                        }}
                        aria-current={active ? 'page' : undefined}
                        className={`flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${
                          active ? 'bg-slate-900 font-medium text-white' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <item.icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                        <span className="flex-1 whitespace-nowrap">{item.label}</span>
                        {queue && queue.count > 0 && <Waiting {...queue} />}
                      </a>
                    </li>
                  )
                })}
              </ul>
              {overview && <SidebarStatus overview={overview} />}
            </nav>
          </aside>

          <main id="main" className="min-w-0 pb-28 pt-6 sm:pt-7 lg:pb-14">
            {recoveryMode && <RecoveryBanner onOpenSettings={() => navigate('settings')} showLink={section !== 'settings'} />}
            {SECTION_IDS.filter(id => visited.includes(id)).map(id => (
              <div key={id} hidden={id !== section}>
                {sections[id]}
              </div>
            ))}
          </main>
        </div>

        {/* Bottom tab bar (below lg) */}
        <nav
          aria-label="Admin sections"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-page pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <ul className="mx-auto grid max-w-2xl grid-cols-5">
            {TABS.map(item => {
              const active = item.id === section
              const queue = waiting[item.id]
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    onClick={event => {
                      event.preventDefault()
                      navigate(item.id)
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={tabClass(active)}
                  >
                    <span className="relative">
                      <item.icon className="h-5 w-5" aria-hidden="true" />
                      {queue && queue.count > 0 && (
                        <span className="absolute -right-4 -top-1 origin-bottom-left scale-[.85]">
                          <Waiting {...queue} />
                        </span>
                      )}
                    </span>
                    {item.short}
                  </a>
                </li>
              )
            })}
            <li>
              <ActionMenu
                label="More sections"
                items={MORE.map(item => ({ key: item.id, label: item.label, icon: item.icon, onSelect: () => navigate(item.id) }))}
                triggerClassName={`${tabClass(MORE.some(item => item.id === section))} w-full`}
                trigger={
                  <>
                    <Ellipsis className="h-5 w-5" aria-hidden="true" />
                    More
                  </>
                }
              />
            </li>
          </ul>
        </nav>
      </div>

      <UserEditModal
        user={editing?.user ?? null}
        initialTab={editing?.tab}
        onChanged={user => setEditing(current => current && { ...current, user })}
        onClose={() => setEditing(null)}
      />
      <AddUserModal open={adding} onClose={() => setAdding(false)} />
      <CredentialsModal open={credentials !== null} entries={credentials ?? []} onClose={() => setCredentials(null)} />
    </AdminContext.Provider>
  )
}

function tabClass(active: boolean): string {
  return `flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
    active ? 'text-indigo-400' : 'text-slate-400 hover:text-white'
  }`
}

function SidebarStatus({ overview }: { overview: NonNullable<AdminContextValue['overview']> }) {
  const { system } = overview
  const rows: [string, boolean, string][] = [
    ['Database', system.schema_ready && system.persistent, system.storage === 'supabase' ? (system.schema_ready ? 'Supabase' : 'Upgrade needed') : system.persistent ? 'On this server' : 'SQLite (local)'],
    ['Email', system.email.configured, system.email.configured ? system.email.provider ?? 'On' : 'Not set up'],
    ['Sign-ins', system.auth_secret_configured, system.auth_secret_configured ? 'Secure' : 'Set AUTH_SECRET'],
  ]
  return (
    <ul className="ml-3 mt-5 space-y-1.5 border-t border-line pt-4">
      {rows.map(([label, ok, value]) => (
        <li key={label} className="flex items-center gap-2 text-xs">
          <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${ok ? 'bg-indigo-400' : 'bg-amber-500'}`} aria-hidden="true" />
          <span className="text-slate-400">{label}</span>
          <span className="ml-auto truncate text-slate-300 first-letter:uppercase">{value}</span>
        </li>
      ))}
    </ul>
  )
}

/** ADMIN_RESET_PASSWORD is still set: the setup password signs in too until it is removed. */
function RecoveryBanner({ onOpenSettings, showLink }: { onOpenSettings: () => void; showLink: boolean }) {
  return (
    <Alert
      tone="warning"
      title="Password recovery is still on"
      className="mb-5"
      action={
        showLink ? (
          <button type="button" onClick={onOpenSettings} className="btn-outline btn-sm">
            Check your admin account
          </button>
        ) : undefined
      }
    >
      While <code className="text-slate-100">ADMIN_RESET_PASSWORD</code> is set on the server, the setup password from your
      server settings also signs in to this dashboard. Now that you have your own password, remove{' '}
      <code className="text-slate-100">ADMIN_RESET_PASSWORD</code> and redeploy.
    </Alert>
  )
}
