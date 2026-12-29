'use client'
// components/admin/OverviewSection.tsx
//
// First screen after sign-in: what needs attention (setup problems, pending
// access requests), then usage at a glance.

import { useState } from 'react'
import { UserPlus, Users } from 'lucide-react'
import { Alert, EmptyState } from '@/components/ui'
import { adminListUsers, type AdminUser, type Overview } from '@/lib/api'
import { formatNumber, formatPhone, formatRelative, formatTime, pluralize } from '@/lib/format'
import { useAdmin, userLabel } from './AdminContext'
import { DailyChart, PlatformSplit } from './charts'
import { useAdminQuery, type AdminQuery } from './hooks'
import { MigrationPanel } from './MigrationPanel'
import { Card, QueryError, SectionHeader, SkeletonRows, Stats, type Stat } from './parts'
import { UserRowActions, useUserActions } from './useUserActions'

export function OverviewSection({ query }: { query: AdminQuery<Overview> }) {
  const { addUser, navigate, credits, creditsOn } = useAdmin()
  const overview = query.data

  const header = (
    <SectionHeader
      id="overview"
      title="Overview"
      description={overview ? `Updated ${formatTime(query.updatedAt)}` : 'Loading…'}
      actions={
        <button type="button" onClick={addUser} className="btn-outline">
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Add user
        </button>
      }
    />
  )

  if (!overview) {
    return (
      <section aria-labelledby="admin-h-overview">
        {header}
        {query.error ? (
          <QueryError message={query.error} onRetry={query.reload} />
        ) : (
          <div className="space-y-5" aria-hidden="true">
            <div className="shimmer h-52 rounded-3xl" />
            <div className="shimmer h-72 rounded-3xl" />
          </div>
        )}
      </section>
    )
  }

  const { users, downloads } = overview
  const figures: Stat[] = [
    {
      label: 'Users',
      value: formatNumber(users.approved),
      hint: users.blocked ? `${formatNumber(users.blocked)} blocked` : `${formatNumber(users.total)} accounts in total`,
      onOpen: () => navigate('users'),
    },
    {
      label: 'Access requests',
      value: formatNumber(users.pending),
      hint: users.pending ? 'Waiting for you' : 'None waiting',
      onOpen: () => navigate('users', { section: 'users', status: 'pending' }),
    },
    {
      label: 'Downloads, 30 days',
      value: formatNumber(downloads.last_30_days),
      hint: `${formatNumber(downloads.today)} today`,
      onOpen: () => navigate('logs'),
    },
  ]
  if (creditsOn && credits) {
    figures.push(
      {
        label: 'Credits used, 30 days',
        value: formatNumber(credits.last_30_days.used),
        hint: `${formatNumber(credits.today.used)} today`,
        onOpen: () => navigate('users', { section: 'users', sort: 'credits_used' }),
      },
      {
        label: 'Received by bKash, 30 days',
        value: `৳${formatNumber(credits.last_30_days.taka)}`,
        hint: `৳${formatNumber(credits.totals.taka)} since the start`,
        onOpen: () => navigate('payments', { section: 'payments', status: 'approved' }),
      },
      {
        label: 'Payments to check',
        value: formatNumber(credits.totals.pending_topups),
        hint: credits.totals.pending_topups ? 'Waiting for you' : 'None waiting',
        onOpen: () => navigate('payments', { section: 'payments', status: 'pending' }),
      },
    )
  } else {
    figures.push({
      label: 'Downloads, 7 days',
      value: formatNumber(downloads.last_7_days),
      hint: `${formatNumber(downloads.today)} today`,
    })
  }

  return (
    <section aria-labelledby="admin-h-overview" className="space-y-5">
      {header}

      {query.error && <QueryError title="Could not refresh the overview" message={query.error} onRetry={query.reload} />}

      <SystemAlerts overview={overview} />

      <Stats items={figures} className={figures.length === 6 ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 xl:grid-cols-4'} />

      {users.pending > 0 && <PendingRequests total={users.pending} />}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Downloads per day" className="xl:col-span-2">
          <DailyChart
            days={downloads.daily.map(({ date, count }) => ({ date, value: count }))}
            measure="Downloads"
            format={count => pluralize(count, 'download')}
          />
        </Card>
        <Card title="By platform" description="Last 30 days">
          <PlatformSplit platforms={downloads.platforms} />
        </Card>
      </div>

      {creditsOn && credits && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Card title="Credits used per day" className="xl:col-span-2">
            <DailyChart
              days={credits.daily.map(({ date, used }) => ({ date, value: used }))}
              measure="Credits used"
              format={count => pluralize(count, 'credit')}
            />
          </Card>
          <TopUsers users={credits.top_users} />
        </div>
      )}

      {users.total === 0 && (
        <Card>
          <EmptyState
            icon={Users}
            title="No users yet"
            description="Share the website link. People ask for access on the home page, and their requests appear here for you to approve. You can also add people yourself."
            action={
              <button type="button" onClick={addUser} className="btn-primary btn-sm">
                Add the first user
              </button>
            }
          />
        </Card>
      )}
    </section>
  )
}

function TopUsers({ users }: { users: AdminUser[] }) {
  const { editUser, navigate } = useAdmin()
  return (
    <Card
      title="Most credits used"
      actions={
        users.length > 0 && (
          <button type="button" onClick={() => navigate('users', { section: 'users', sort: 'credits_used' })} className="text-link text-[13px]">
            All users
          </button>
        )
      }
      bodyClassName="pb-2"
    >
      {users.length === 0 ? (
        <p className="px-4 pb-3 text-sm text-slate-400 sm:px-5">Nobody has used credits yet.</p>
      ) : (
        <ul>
          {users.map(user => (
            <li key={user.id} className="border-t border-line">
              <button
                type="button"
                onClick={() => editUser(user, 'credits')}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-band sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-white">{userLabel(user)}</span>
                  <span className="block text-xs text-slate-400">{pluralize(user.total_downloads, 'download')}</span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-medium tabular-nums text-white">{formatNumber(user.credits_used)}</span>
                  <span className="block text-xs tabular-nums text-slate-400">{formatNumber(user.credits)} left</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ── Setup / health warnings ───────────────────────────────────────────────────

function SystemAlerts({ overview }: { overview: Overview }) {
  const { navigate, credits, creditsOn } = useAdmin()
  const [showSql, setShowSql] = useState(false)
  const { system } = overview
  const goSettings = (
    <button type="button" onClick={() => navigate('settings')} className="btn-outline btn-sm">
      Open settings
    </button>
  )

  return (
    <>
      {creditsOn && credits && !credits.rules.bkash_number && (
        <Alert tone="warning" title="Your bKash number is missing" action={goSettings}>
          Nobody can buy credits until you enter the number that receives the money.
        </Alert>
      )}
      {!system.schema_ready && (
        <Alert
          tone="danger"
          title="Database upgrade needed"
          action={
            <button type="button" onClick={() => setShowSql(v => !v)} aria-expanded={showSql} className="btn-outline btn-sm">
              {showSql ? 'Hide upgrade steps' : 'Show upgrade steps'}
            </button>
          }
        >
          The database needs a one-time upgrade. Until it’s done, requesting access, signing in and downloading won’t work.
        </Alert>
      )}
      {!system.schema_ready && showSql && (
        <Card title="Upgrade the database">
          <MigrationPanel />
        </Card>
      )}
      {!system.persistent && (
        <Alert tone="warning" title="Data is stored in the app’s own folder (SQLite)">
          Accounts, credits and download history can be lost when the server restarts or redeploys. Before launch, set{' '}
          <code className="text-slate-100">LOCAL_DB_PATH</code> to a file on a permanent disk, or{' '}
          <code className="text-slate-100">SUPABASE_URL</code> and <code className="text-slate-100">SUPABASE_SERVICE_KEY</code>.
        </Alert>
      )}
      {!system.email.configured && (
        <Alert tone="warning" title="Email isn’t set up" action={goSettings}>
          {system.email.issue ? `${system.email.issue} ` : ''}
          You can still approve users, but you’ll have to share each password yourself, and “Forgot password?” emails can’t be sent.
        </Alert>
      )}
      {!system.auth_secret_configured && (
        <Alert tone="warning" title="AUTH_SECRET is not set" action={goSettings}>
          Sign-ins use a fallback key. Set <code className="text-slate-100">AUTH_SECRET</code> on the server to a random value of at
          least 32 characters, so users stay signed in when other settings change.
        </Alert>
      )}
    </>
  )
}

// ── Pending access requests ───────────────────────────────────────────────────

const PREVIEW_SIZE = 5

function PendingRequests({ total }: { total: number }) {
  const { revisions, navigate, editUser } = useAdmin()
  const actions = useUserActions()
  // Oldest first: first come, first served.
  const query = useAdminQuery(`pending-preview|${revisions.users}|${revisions.settings}`, () =>
    adminListUsers({ status: 'pending', page_size: PREVIEW_SIZE, sort: 'created_at', order: 'asc' }),
  )
  const items = query.data?.items ?? []

  return (
    <Card
      title={`${pluralize(total, 'access request')} waiting`}
      description="Approving sends the user a temporary password by email."
      bodyClassName=""
      actions={
        <button
          type="button"
          onClick={() => navigate('users', { section: 'users', status: 'pending' })}
          className="btn-outline btn-sm"
        >
          Review all
        </button>
      }
    >
      {query.error && !items.length ? (
        <div className="px-4 pb-4 sm:px-5">
          <QueryError message={query.error} onRetry={query.reload} />
        </div>
      ) : !query.data ? (
        <div className="px-4 pb-4 sm:px-5">
          <SkeletonRows count={Math.min(total, 3)} className="h-14" />
        </div>
      ) : (
        <ul className={`transition-opacity ${query.stale ? 'opacity-60' : ''}`}>
          {items.map(user => (
            <li key={user.id} className="flex items-center gap-3 border-t border-line px-4 py-3 sm:px-5">
              <button
                type="button"
                onClick={() => editUser(user)}
                className="group min-w-0 flex-1 text-left"
              >
                <span className="block min-w-0">
                  <span className="block truncate text-sm font-medium text-white underline-offset-2 group-hover:underline">{userLabel(user)}</span>
                  <span className="block text-xs text-slate-400 truncate">
                    {[user.name ? user.email : null, user.phone ? formatPhone(user.phone) : null].filter(Boolean).join(' · ') ||
                      'No phone number'}
                  </span>
                  <span className="block truncate text-xs text-slate-400">
                    {user.note ? `${user.note} · ` : ''}requested {formatRelative(user.created_at)}
                  </span>
                </span>
              </button>
              <UserRowActions user={user} actions={actions} />
            </li>
          ))}
          {total > items.length && items.length > 0 && (
            <li className="border-t border-line px-4 py-2.5 text-xs text-slate-400 sm:px-5">
              and {pluralize(total - items.length, 'more request')}:{' '}
              <button
                type="button"
                onClick={() => navigate('users', { section: 'users', status: 'pending' })}
                className="text-link"
              >
                review all
              </button>
            </li>
          )}
        </ul>
      )}
    </Card>
  )
}
