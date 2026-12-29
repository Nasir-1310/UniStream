'use client'
// components/admin/PaymentsSection.tsx
//
// Payments users say they sent by bKash. The admin looks each one up in the
// bKash app and approves it (the credits are added at once) or rejects it
// with a reason the user gets to read.

import { useState, type FormEvent } from 'react'
import { Search, Wallet, X } from 'lucide-react'
import { Alert, Badge, EmptyState, Field, Modal, Pagination, Spinner, describedBy, useToast, type BadgeTone } from '@/components/ui'
import { apiErrorMessage } from '@/lib/api'
import { adminApproveTopup, adminListTopups, adminRejectTopup, type Topup, type TopupStatus } from '@/lib/credits'
import { EMPTY, formatDate, formatNumber, formatPhone, formatRelative } from '@/lib/format'
import { useAdmin, type NavigationIntent } from './AdminContext'
import { useAdminQuery, useDebouncedValue } from './hooks'
import { CHOICE, CopyButton, DetailList, FilterTabs, QueryError, SectionHeader, SkeletonRows, Stats, TABLE_HEAD } from './parts'

type Filter = TopupStatus | 'all'
type PaymentsIntent = Extract<NavigationIntent, { section: 'payments' }>

const PAGE_SIZE = 25

const STATUS: Record<TopupStatus, { tone: BadgeTone; label: string }> = {
  pending: { tone: 'warning', label: 'To check' },
  approved: { tone: 'success', label: 'Approved' },
  rejected: { tone: 'danger', label: 'Rejected' },
}

const NOTHING: Record<Filter, { title: string; text: string }> = {
  pending: { title: 'Nothing to check', text: 'When a user reports a bKash payment, it appears here.' },
  approved: { title: 'No approved payments yet', text: 'Payments you approve are kept here.' },
  rejected: { title: 'No rejected payments', text: 'Payments you reject are kept here with the reason.' },
  all: { title: 'No payments yet', text: 'When a user reports a bKash payment, it appears here.' },
}

export function PaymentsSection({ intent }: { intent?: PaymentsIntent }) {
  const { credits, creditsOn, revisions, navigate } = useAdmin()
  const [filter, setFilter] = useState<Filter>(intent?.status ?? 'pending')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [deciding, setDeciding] = useState<{ topup: Topup; approve: boolean } | null>(null)
  const q = useDebouncedValue(search.trim(), 350)
  const waiting = credits?.totals.pending_topups

  // `waiting` is asked for every minute: a new payment brings a new list.
  const query = useAdminQuery(`topups|${filter}|${q}|${page}|${waiting ?? ''}|${revisions.credits}`, () =>
    adminListTopups({ status: filter, q: q || undefined, page, page_size: PAGE_SIZE }),
  )
  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0

  return (
    <section aria-labelledby="admin-h-payments" className="space-y-5">
      <SectionHeader id="payments" title="Payments" description="Check each one in your bKash app, then approve it to add the credits." />

      {credits && !creditsOn && (
        <Alert tone="info" title="Credits are switched off" action={<SettingsButton onClick={() => navigate('settings')} />}>
          Downloads are free within the daily limits, and users can’t send payments.
        </Alert>
      )}
      {creditsOn && credits && !credits.rules.bkash_number && (
        <Alert tone="warning" title="Your bKash number is missing" action={<SettingsButton onClick={() => navigate('settings')} />}>
          Nobody can buy credits until you enter the number that receives the money.
        </Alert>
      )}

      {credits && (
        <Stats
          items={[
            { label: 'Received today', value: `৳${formatNumber(credits.today.taka)}` },
            { label: 'Received, 30 days', value: `৳${formatNumber(credits.last_30_days.taka)}` },
            { label: 'Received in total', value: `৳${formatNumber(credits.totals.taka)}` },
            {
              label: 'Credits users still have',
              value: formatNumber(credits.totals.balance),
              hint: `${formatNumber(credits.totals.used)} used so far`,
            },
          ]}
        />
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <FilterTabs
          label="Filter by status"
          tabs={[
            { id: 'pending', label: 'To check', count: waiting },
            { id: 'approved', label: 'Approved' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'all', label: 'All' },
          ]}
          value={filter}
          onChange={id => {
            setFilter(id)
            setPage(1)
          }}
        />
        <div className="relative lg:w-72">
          <label htmlFor="payments-search" className="sr-only">
            Search payments
          </label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <input
            id="payments-search"
            type="search"
            value={search}
            onChange={event => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="TrxID, number or user"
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
              className="btn-icon absolute right-0 top-1/2 -translate-y-1/2"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {query.error && <QueryError message={query.error} onRetry={query.reload} title="Could not load the payments" />}

      {!query.data ? (
        query.error ? null : (
          <SkeletonRows count={4} className="h-14" />
        )
      ) : (
        <div className={`surface-card overflow-hidden transition-opacity ${query.stale ? 'opacity-60' : ''}`} aria-busy={query.loading}>
          {items.length === 0 ? (
            q ? (
              <EmptyState icon={Search} title="No payments match" description={`Nothing found for “${q}”.`} />
            ) : (
              <EmptyState icon={Wallet} title={NOTHING[filter].title} description={NOTHING[filter].text} />
            )
          ) : (
            <PaymentList items={items} onDecide={(topup, approve) => setDeciding({ topup, approve })} />
          )}
          {total > PAGE_SIZE && (
            <div className="border-t border-line px-4 py-3 sm:px-5">
              <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} disabled={query.loading} itemLabel="payments" />
            </div>
          )}
        </div>
      )}

      {deciding?.approve === true && <ApproveDialog topup={deciding.topup} onClose={() => setDeciding(null)} />}
      {deciding?.approve === false && <RejectDialog topup={deciding.topup} onClose={() => setDeciding(null)} />}
    </section>
  )
}

function SettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn-outline btn-sm">
      Open settings
    </button>
  )
}

// ── The list ──────────────────────────────────────────────────────────────────

interface PaymentListProps {
  items: Topup[]
  onDecide: (topup: Topup, approve: boolean) => void
}

function PaymentList({ items, onDecide }: PaymentListProps) {
  return (
    <>
      <table className="hidden w-full table-fixed text-left text-sm md:table">
        <caption className="sr-only">Payments</caption>
        <thead>
          <tr className={TABLE_HEAD}>
            <th scope="col" className="w-[120px] pl-5 pr-3">
              Amount
            </th>
            <th scope="col" className="px-3">
              User
            </th>
            <th scope="col" className="w-[150px] px-3">
              Sent from
            </th>
            <th scope="col" className="w-[165px] px-3">
              TrxID
            </th>
            <th scope="col" className="w-[190px] pl-3 pr-5">
              <span className="sr-only">Status or actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map(topup => (
            <tr key={topup.id} className="align-top">
              <td className="py-3 pl-5 pr-3">
                <Amount topup={topup} />
              </td>
              <td className="min-w-0 px-3 py-3">
                <Payer topup={topup} />
                <p className="text-xs text-slate-400" title={formatDate(topup.created_at)}>
                  {formatRelative(topup.created_at)}
                </p>
              </td>
              <td className="px-3 py-3 tabular-nums text-slate-200">{formatPhone(topup.sender)}</td>
              <td className="px-3 py-3">
                <TrxId topup={topup} />
              </td>
              <td className="py-3 pl-3 pr-5">
                <Decision topup={topup} onDecide={onDecide} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y divide-line md:hidden">
        {items.map(topup => (
          <li key={topup.id} className="px-4 py-4">
            <div className="flex items-start justify-between gap-3">
              <Amount topup={topup} />
              <p className="text-right text-xs text-slate-400" title={formatDate(topup.created_at)}>
                {formatRelative(topup.created_at)}
              </p>
            </div>
            <div className="mt-2 space-y-1 text-sm">
              <Payer topup={topup} />
              <p className="tabular-nums text-slate-300">From {formatPhone(topup.sender)}</p>
              <TrxId topup={topup} />
            </div>
            <div className="mt-3">
              <Decision topup={topup} onDecide={onDecide} />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

function Amount({ topup }: { topup: Topup }) {
  return (
    <div className="tabular-nums">
      <p className="text-[15px] font-semibold text-white">৳{formatNumber(topup.taka)}</p>
      <p className="text-xs text-slate-400">{formatNumber(topup.credits)} credits</p>
    </div>
  )
}

function Payer({ topup }: { topup: Topup }) {
  const { navigate } = useAdmin()
  if (!topup.user_id) {
    return (
      <p className="truncate text-slate-400" title="This account was deleted">
        {topup.identifier || EMPTY} (deleted)
      </p>
    )
  }
  return (
    <button
      type="button"
      onClick={() => navigate('users', { section: 'users', q: topup.identifier })}
      className="block max-w-full truncate text-left text-white underline-offset-2 hover:underline"
      title="Show this user"
    >
      {topup.identifier}
    </button>
  )
}

function TrxId({ topup }: { topup: Topup }) {
  return (
    <span className="-my-2 inline-flex items-center gap-0.5">
      <span className="font-medium tabular-nums text-white">{topup.trx_id}</span>
      <CopyButton text={topup.trx_id} label={`Copy TrxID ${topup.trx_id}`} iconOnly className="btn-icon" />
    </span>
  )
}

function Decision({ topup, onDecide }: { topup: Topup; onDecide: PaymentListProps['onDecide'] }) {
  if (topup.status === 'pending') {
    return (
      <div className="flex gap-2 md:justify-end">
        <button type="button" onClick={() => onDecide(topup, true)} className="btn-primary btn-sm max-md:flex-1">
          Approve
        </button>
        <button type="button" onClick={() => onDecide(topup, false)} className="btn-outline max-md:flex-1">
          Reject
        </button>
      </div>
    )
  }
  const status = STATUS[topup.status]
  return (
    <div className="md:text-right">
      <Badge tone={status.tone} dot>
        {status.label}
      </Badge>
      {topup.decided_at && <p className="mt-0.5 text-xs text-slate-400">{formatDate(topup.decided_at)}</p>}
      {topup.note && <p className="mt-0.5 break-words text-xs text-slate-400">{topup.note}</p>}
    </div>
  )
}

// ── Approve, reject ───────────────────────────────────────────────────────────

/** What both dialogs share: sending the answer, and what became of it. */
function useDecision(onClose: () => void) {
  const { invalidate, handleAuthError } = useAdmin()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async (request: () => Promise<unknown>, done: string, description?: string) => {
    setBusy(true)
    setError(null)
    try {
      await request()
      toast.success(done, { description })
      invalidate('credits', 'users')
      onClose()
    } catch (err) {
      setBusy(false)
      if (!handleAuthError(err)) setError(apiErrorMessage(err, 'Could not save this. Please try again.'))
    }
  }
  return { busy, error, send }
}

function PaymentFacts({ topup }: { topup: Topup }) {
  return (
    <DetailList
      items={[
        ['User', topup.identifier || EMPTY],
        ['Sent', formatDate(topup.created_at)],
        ['Sent from', formatPhone(topup.sender)],
        ['TrxID', <span key="t" className="select-all font-medium">{topup.trx_id}</span>],
      ]}
    />
  )
}

function ApproveDialog({ topup, onClose }: { topup: Topup; onClose: () => void }) {
  const { credits } = useAdmin()
  const { busy, error, send } = useDecision(onClose)
  const [taka, setTaka] = useState(String(topup.taka))
  const received = Number(taka)
  const valid = /^\d{1,7}$/.test(taka.trim()) && received > 0
  // The amount as reported keeps the price of the day it was sent.
  const given = received === topup.taka ? topup.credits : received * (credits?.rules.credits_per_taka ?? 10)

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!valid || busy) return
    void send(
      () => adminApproveTopup(topup.id, received === topup.taka ? undefined : received),
      `${formatNumber(given)} credits added`,
      topup.identifier,
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      dismissible={!busy}
      title={`Approve ৳${formatNumber(topup.taka)}?`}
      description="First find this TrxID in your bKash app and compare the amount."
      footer={
        <>
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" form="approve-payment" disabled={!valid || busy} className="btn-primary">
            {busy && <Spinner size="sm" label={null} />}
            {valid ? `Add ${formatNumber(given)} credits` : 'Add credits'}
          </button>
        </>
      }
    >
      <form id="approve-payment" onSubmit={onSubmit} noValidate className="space-y-5">
        <PaymentFacts topup={topup} />
        <Field
          htmlFor="approve-taka"
          label="Taka received"
          error={valid ? null : 'Enter a whole amount in taka.'}
          hint="Change it when a different amount arrived."
        >
          <input
            id="approve-taka"
            inputMode="numeric"
            autoComplete="off"
            value={taka}
            disabled={busy}
            onChange={event => setTaka(event.target.value)}
            aria-invalid={valid ? undefined : true}
            aria-describedby={describedBy('approve-taka', valid ? null : 'error', 'hint')}
            className="input-field max-w-[10rem] tabular-nums"
          />
        </Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Modal>
  )
}

/** Ready answers, in Bangla like the page the user reads them on. */
const REASONS = ['এই TrxID-তে কোনো টাকা আসেনি', 'টাকার পরিমাণ মেলেনি', 'যে নম্বর থেকে পাঠানো, সেটা মেলেনি']
const REASON_MAX = 200

function RejectDialog({ topup, onClose }: { topup: Topup; onClose: () => void }) {
  const { busy, error, send } = useDecision(onClose)
  const [note, setNote] = useState(REASONS[0])

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!busy) void send(() => adminRejectTopup(topup.id, note.trim()), 'Payment rejected', topup.identifier)
  }

  return (
    <Modal
      open
      onClose={onClose}
      dismissible={!busy}
      title={`Reject ৳${formatNumber(topup.taka)}?`}
      description="No credits are added. The user can report the payment again."
      footer={
        <>
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" form="reject-payment" disabled={busy} className="btn-danger">
            {busy && <Spinner size="sm" label={null} />}
            Reject payment
          </button>
        </>
      }
    >
      <form id="reject-payment" onSubmit={onSubmit} noValidate className="space-y-5">
        <PaymentFacts topup={topup} />
        <Field htmlFor="reject-note" label="Reason" optional hint="The user reads this on their credits page.">
          <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Ready answers">
            {REASONS.map(reason => (
              <button key={reason} type="button" disabled={busy} aria-pressed={note === reason} onClick={() => setNote(reason)} className={CHOICE}>
                {reason}
              </button>
            ))}
          </div>
          <textarea
            id="reject-note"
            rows={2}
            value={note}
            maxLength={REASON_MAX}
            disabled={busy}
            onChange={event => setNote(event.target.value)}
            aria-describedby={describedBy('reject-note', null, 'hint')}
            className="input-field"
          />
        </Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Modal>
  )
}
