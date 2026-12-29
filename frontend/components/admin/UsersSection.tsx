'use client'
// components/admin/UsersSection.tsx
//
// Every account: server-side search, status filter, sort and pagination
// (fine for thousands of users), a table from md up and cards on phones,
// row selection with bulk approve / block / delete, and per-user actions.

import { useState, type ReactNode } from 'react'
import { Ban, CircleCheck, Clock3, Search, Trash2, UserPlus, Users, X } from 'lucide-react'
import { Badge, EmptyState, Pagination, StatusBadge } from '@/components/ui'
import { adminListUsers, type AdminUser, type UserSort, type UserStatus } from '@/lib/api'
import { EMPTY, formatNumber, formatPhone, formatRelative } from '@/lib/format'
import { useAdmin, userLabel, type NavigationIntent } from './AdminContext'
import { useAdminQuery, useDebouncedValue } from './hooks'
import { Checkbox, FilterTabs, QueryError, SectionHeader, SkeletonRows, TABLE_HEAD } from './parts'
import { UserMainAction, UserMenu, UserRowActions, useUserActions, type UserActions } from './useUserActions'

type StatusFilter = 'all' | UserStatus

const STATUS_TABS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'blocked', label: 'Blocked' },
]

const SORTS: Record<string, { label: string; sort: UserSort; order: 'asc' | 'desc' }> = {
  newest: { label: 'Newest first', sort: 'created_at', order: 'desc' },
  oldest: { label: 'Oldest first', sort: 'created_at', order: 'asc' },
  name: { label: 'Name (A–Z)', sort: 'name', order: 'asc' },
  downloaded: { label: 'Last download', sort: 'last_download_at', order: 'desc' },
  signedIn: { label: 'Last sign-in', sort: 'last_login_at', order: 'desc' },
  downloads: { label: 'Most downloads', sort: 'total_downloads', order: 'desc' },
  credits_used: { label: 'Most credits used', sort: 'credits_used', order: 'desc' },
  credits: { label: 'Most credits left', sort: 'credits', order: 'desc' },
  taka_paid: { label: 'Paid the most', sort: 'taka_paid', order: 'desc' },
}

const PAGE_SIZES = [10, 25, 50, 100]

type UsersIntent = Extract<NavigationIntent, { section: 'users' }>

export function UsersSection({ intent }: { intent?: UsersIntent }) {
  const { revisions, overview, addUser, creditsOn } = useAdmin()
  const [status, setStatus] = useState<StatusFilter>(intent?.status ?? 'all')
  const [search, setSearch] = useState(intent?.q ?? '')
  // Pending requests read best oldest-first (first come, first served).
  const [sortKey, setSortKey] = useState(intent?.sort ?? (intent?.status === 'pending' ? 'oldest' : 'newest'))
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const q = useDebouncedValue(search.trim(), 350)
  const sort = SORTS[sortKey]

  const query = useAdminQuery(
    `users|${status}|${q}|${page}|${pageSize}|${sortKey}|${revisions.users}|${revisions.credits}|${revisions.settings}`,
    () =>
      adminListUsers({
        status: status === 'all' ? undefined : status,
        q: q || undefined,
        page,
        page_size: pageSize,
        sort: sort.sort,
        order: sort.order,
      }),
  )
  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0

  // Selection belongs to one page of one filter; changing either clears it.
  const scope = `${status}|${q}|${page}|${pageSize}|${sortKey}`
  const [selection, setSelection] = useState<{ scope: string; ids: string[] }>({ scope: '', ids: [] })
  const visibleIds = items.map(user => user.id)
  const selectedIds = selection.scope === scope ? selection.ids.filter(id => visibleIds.includes(id)) : []
  const selectedUsers = items.filter(user => selectedIds.includes(user.id))
  const allSelected = items.length > 0 && selectedIds.length === items.length

  const toggle = (id: string, on: boolean) =>
    setSelection({ scope, ids: on ? [...selectedIds, id] : selectedIds.filter(other => other !== id) })
  const toggleAll = (on: boolean) => setSelection({ scope, ids: on ? visibleIds : [] })
  const clearSelection = () => setSelection({ scope, ids: [] })

  const actions = useUserActions({
    // Step back a page when the last rows of a later page were deleted.
    onRemoved: ids => {
      if (page > 1 && ids.length >= items.length) setPage(current => Math.max(1, current - 1))
    },
  })

  const runBulk = async (action: Parameters<UserActions['bulk']>[1]) => {
    const done = await actions.bulk(selectedUsers, action)
    if (done) clearSelection()
  }

  const counts = overview?.users
  const countFor = (id: StatusFilter) => (counts ? (id === 'all' ? counts.total : counts[id]) : null)
  const filtered = status !== 'all' || q !== ''
  const bulkBusy = Boolean(actions.busy.bulk)

  return (
    <section aria-labelledby="admin-h-users">
      <SectionHeader
        id="users"
        title="Users"
        description={creditsOn ? 'Everyone with an account: credits, downloads and payments.' : 'Everyone with an account: downloads and daily limits.'}
        actions={
          <button type="button" onClick={addUser} className="btn-outline">
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            Add user
          </button>
        }
      />

      {/* Filters */}
      <div className="mb-4 space-y-4">
        <FilterTabs
          label="Filter by status"
          tabs={STATUS_TABS.map(tab => ({ ...tab, count: countFor(tab.id) }))}
          value={status}
          onChange={id => {
            setStatus(id)
            setPage(1)
          }}
        />

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <label htmlFor="users-search" className="sr-only">
              Search users
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" aria-hidden="true" />
            <input
              id="users-search"
              type="search"
              value={search}
              onChange={e => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Search name, email, phone or note"
              autoComplete="off"
              spellCheck={false}
              className="input-field !pl-9 !pr-10"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setPage(1)
                }}
                aria-label="Clear search"
                className="absolute right-0 top-1/2 -translate-y-1/2 btn-icon"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="sm:w-52">
            <label htmlFor="users-sort" className="sr-only">
              Sort users
            </label>
            <select
              id="users-sort"
              value={sortKey}
              onChange={e => {
                setSortKey(e.target.value)
                setPage(1)
              }}
              className="input-field"
            >
              {Object.entries(SORTS).map(([key, option]) => (
                <option key={key} value={key}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {query.error && (
        <div className="mb-4">
          <QueryError message={query.error} onRetry={query.reload} title="Could not load users" />
        </div>
      )}

      <div className="surface-card overflow-hidden">
        {!query.data ? (
          query.error ? null : (
            <div className="p-4">
              <SkeletonRows count={6} className="h-14" />
            </div>
          )
        ) : items.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={Search}
              title="No users match"
              description={q ? `Nothing found for “${q}”${status !== 'all' ? ` among ${status} users` : ''}.` : `There are no ${status} users.`}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setSearch('')
                    setStatus('all')
                    setPage(1)
                  }}
                  className="btn-outline"
                >
                  Clear filters
                </button>
              }
            />
          ) : total > 0 ? (
            <EmptyState
              icon={Users}
              title="This page is empty"
              action={
                <button type="button" onClick={() => setPage(1)} className="btn-outline">
                  Go to the first page
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={Users}
              title="No users yet"
              description="Access requests from the home page appear here. You can also add people yourself."
              action={
                <button type="button" onClick={addUser} className="btn-primary btn-sm">
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  Add user
                </button>
              }
            />
          )
        ) : (
          <div className={`transition-opacity ${query.stale ? 'opacity-60' : ''}`} aria-busy={query.loading}>
            <UsersTable
              items={items}
              selectedIds={selectedIds}
              allSelected={allSelected}
              onToggle={toggle}
              onToggleAll={toggleAll}
              actions={actions}
            />
            <UsersCards items={items} selectedIds={selectedIds} allSelected={allSelected} onToggle={toggle} onToggleAll={toggleAll} actions={actions} />
          </div>
        )}

        {query.data && total > 0 && (
          <div className="border-t border-line px-4 sm:px-5 py-3">
            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={next => {
                setPage(next)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              pageSizeOptions={PAGE_SIZES}
              onPageSizeChange={size => {
                setPageSize(size)
                setPage(1)
              }}
              disabled={query.loading}
              itemLabel="users"
            />
          </div>
        )}
      </div>

      {/* Bulk actions: sticks to the bottom of the screen (above the tab bar on phones) while rows are selected. */}
      {selectedIds.length > 0 && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 z-20 mt-3">
          <div
            role="region"
            aria-label="Bulk actions"
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-raised px-3 py-2.5 shadow-pop"
          >
            <p className="mr-auto pl-1 text-[13px] text-slate-200 max-sm:w-[calc(100%-3.25rem)]" aria-live="polite">
              <span className="font-semibold text-white">{selectedIds.length}</span> selected
            </p>
            <button type="button" onClick={clearSelection} className="btn-icon sm:order-last" aria-label="Clear selection" title="Clear selection">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
            {selectedUsers.some(user => user.status !== 'approved') && (
              <button type="button" disabled={bulkBusy} onClick={() => runBulk('approve')} className="btn-outline max-sm:flex-1">
                <CircleCheck className="w-4 h-4" aria-hidden="true" />
                Approve
              </button>
            )}
            {selectedUsers.some(user => user.status !== 'blocked') && (
              <button type="button" disabled={bulkBusy} onClick={() => runBulk('block')} className="btn-outline max-sm:flex-1">
                <Ban className="w-4 h-4" aria-hidden="true" />
                Block
              </button>
            )}
            {selectedUsers.some(user => user.status === 'approved') && (
              <button type="button" disabled={bulkBusy} onClick={() => runBulk('pending')} className="btn-outline max-sm:hidden">
                <Clock3 className="w-4 h-4" aria-hidden="true" />
                Move to pending
              </button>
            )}
            <button type="button" disabled={bulkBusy} onClick={() => runBulk('delete')} className="btn-outline max-sm:flex-1 text-red-300 hover:text-red-200">
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Delete
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

// ── Shared cell content ───────────────────────────────────────────────────────

interface ListProps {
  items: AdminUser[]
  selectedIds: string[]
  allSelected: boolean
  onToggle: (id: string, on: boolean) => void
  onToggleAll: (on: boolean) => void
  actions: UserActions
}

function UserIdentity({ user }: { user: AdminUser }) {
  const { editUser } = useAdmin()
  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => editUser(user)}
        className="block max-w-full truncate text-left text-sm font-medium text-white underline-offset-2 hover:underline"
        title="Details and credits"
      >
        {userLabel(user)}
      </button>
      {user.name && (user.email || !user.phone) && (
        <p className="truncate text-xs text-slate-400" title={user.email ?? undefined}>
          {user.email ?? user.identifier ?? EMPTY}
        </p>
      )}
      {(user.phone || user.note) && (
        <p className="truncate text-xs text-slate-400" title={user.note ?? undefined}>
          {[user.phone ? formatPhone(user.phone) : null, user.note].filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  )
}

function StatusCell({ user }: { user: AdminUser }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge status={user.status} />
        {user.status === 'approved' && !user.has_password && (
          <Badge tone="warning" title="They can’t sign in until you send a password">
            No password
          </Badge>
        )}
        {user.status === 'approved' && user.has_password && user.temp_password && (
          <Badge title="Still using the temporary password from the admin">Temporary password</Badge>
        )}
      </div>
      <p className="mt-0.5 text-xs text-slate-400">{lastActive(user)}</p>
    </div>
  )
}

/** A figure with a second one under it. */
function Figure({ value, more }: { value: ReactNode; more: ReactNode }) {
  return (
    <>
      <span className="block text-sm tabular-nums text-white">{value}</span>
      <span className="block text-xs tabular-nums text-slate-400">{more}</span>
    </>
  )
}

function CreditsFigure({ user }: { user: AdminUser }) {
  return <Figure value={formatNumber(user.credits_used)} more={`${formatNumber(user.credits)} left`} />
}

/** Downloads in all and today; with credits off also today's limit. */
function DownloadsFigure({ user }: { user: AdminUser }) {
  const { creditsOn } = useAdmin()
  const limit = creditsOn || user.effective_limit === null ? '' : ` of ${formatNumber(user.effective_limit)}`
  return <Figure value={formatNumber(user.total_downloads)} more={`${formatNumber(user.used_today)}${limit} today`} />
}

function lastActive(user: AdminUser): string {
  if (user.last_download_at) return `Downloaded ${formatRelative(user.last_download_at)}`
  if (user.last_login_at) return `Signed in ${formatRelative(user.last_login_at)}`
  return user.status === 'pending' ? `Asked ${formatRelative(user.created_at)}` : 'Not active yet'
}

// ── Table (md and up) ─────────────────────────────────────────────────────────

function UsersTable({ items, selectedIds, allSelected, onToggle, onToggleAll, actions }: ListProps) {
  const { creditsOn } = useAdmin()
  return (
    <table className="hidden w-full table-fixed text-left md:table">
      <caption className="sr-only">Users</caption>
      <thead>
        <tr className={TABLE_HEAD}>
          <th scope="col" className="w-12 pl-5 pr-1">
            <Checkbox
              checked={allSelected}
              indeterminate={selectedIds.length > 0 && !allSelected}
              onChange={onToggleAll}
              label="Select all users on this page"
            />
          </th>
          <th scope="col" className="px-3">
            User
          </th>
          <th scope="col" className="w-[160px] px-3">
            Status
          </th>
          <th scope="col" className="w-[92px] px-3 text-right">
            Downloads
          </th>
          {creditsOn && (
            <>
              <th scope="col" className="w-[104px] px-3 text-right">
                Credits used
              </th>
              <th scope="col" className="hidden w-[84px] px-3 text-right xl:table-cell">
                Paid
              </th>
            </>
          )}
          <th scope="col" className="w-[148px] pl-3 pr-4">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {items.map(user => {
          const selected = selectedIds.includes(user.id)
          return (
            <tr key={user.id} className={`align-middle transition-colors ${selected ? 'bg-indigo-950' : 'hover:bg-band'}`}>
              <td className="py-3 pl-5 pr-1">
                <Checkbox checked={selected} onChange={on => onToggle(user.id, on)} label={`Select ${userLabel(user)}`} />
              </td>
              <td className="min-w-0 px-3 py-3">
                <UserIdentity user={user} />
              </td>
              <td className="px-3 py-3">
                <StatusCell user={user} />
              </td>
              <td className="px-3 py-3 text-right">
                <DownloadsFigure user={user} />
              </td>
              {creditsOn && (
                <>
                  <td className="px-3 py-3 text-right">
                    <CreditsFigure user={user} />
                  </td>
                  <td className="hidden px-3 py-3 text-right text-sm tabular-nums text-white xl:table-cell">৳{formatNumber(user.taka_paid)}</td>
                </>
              )}
              <td className="py-3 pl-3 pr-4">
                <UserRowActions user={user} actions={actions} />
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

// ── Cards (phones) ────────────────────────────────────────────────────────────

function UsersCards({ items, selectedIds, allSelected, onToggle, onToggleAll, actions }: ListProps) {
  const { creditsOn } = useAdmin()
  return (
    <div className="md:hidden">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <Checkbox
          checked={allSelected}
          indeterminate={selectedIds.length > 0 && !allSelected}
          onChange={onToggleAll}
          label="Select all users on this page"
        />
        <span className="text-xs text-slate-400">Select all on this page</span>
      </div>
      <ul className="divide-y divide-line">
        {items.map(user => {
          const selected = selectedIds.includes(user.id)
          return (
            <li key={user.id} className={`px-4 py-4 ${selected ? 'bg-indigo-950' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="pt-0.5">
                  <Checkbox checked={selected} onChange={on => onToggle(user.id, on)} label={`Select ${userLabel(user)}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <UserIdentity user={user} />
                    </div>
                    <div className="-mr-2.5 -mt-2.5">
                      <UserMenu user={user} actions={actions} />
                    </div>
                  </div>
                  <div className="mt-2.5">
                    <StatusCell user={user} />
                  </div>
                  <dl className="mt-3 flex gap-8 text-xs text-slate-400">
                    <div>
                      <dt>Downloads</dt>
                      <dd>
                        <DownloadsFigure user={user} />
                      </dd>
                    </div>
                    {creditsOn && (
                      <>
                        <div>
                          <dt>Credits used</dt>
                          <dd>
                            <CreditsFigure user={user} />
                          </dd>
                        </div>
                        <div>
                          <dt>Paid</dt>
                          <dd className="text-sm tabular-nums text-white">৳{formatNumber(user.taka_paid)}</dd>
                        </div>
                      </>
                    )}
                  </dl>
                  <UserMainAction user={user} actions={actions} className="mt-3 w-full" />
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
