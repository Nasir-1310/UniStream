'use client'
// components/admin/UserCredits.tsx
//
// The credits half of the user dialog: what the account has, used and paid,
// giving or taking credits by hand, and every change of the balance.

import { useState, type FormEvent } from 'react'
import { Alert, Field, Pagination, Spinner, describedBy, useToast } from '@/components/ui'
import { apiErrorMessage, type AdminUser } from '@/lib/api'
import { adminAdjustCredits, adminUserLedger, takaOf, type CreditEntry, type CreditEntryKind } from '@/lib/credits'
import { formatDate, formatNumber, pluralize } from '@/lib/format'
import { useAdmin } from './AdminContext'
import { useAdminQuery } from './hooks'
import { QueryError, SkeletonRows, Stats, TABLE_HEAD } from './parts'

const PAGE_SIZE = 10
const NOTE_MAX = 200

const KINDS: Record<CreditEntryKind, string> = {
  welcome: 'Free credits for a new account',
  topup: 'bKash payment',
  download: 'Download',
  refund: 'Refund',
  adjust: 'Changed by an admin',
}

export function UserCredits({ user, onChanged }: { user: AdminUser; onChanged: (user: AdminUser) => void }) {
  const { credits, revisions } = useAdmin()
  const [page, setPage] = useState(1)
  const ledger = useAdminQuery(`ledger|${user.id}|${page}|${revisions.credits}`, () => adminUserLedger(user.id, page, PAGE_SIZE))
  const rules = credits?.rules

  return (
    <div className="space-y-6">
      <Stats
        className="grid-cols-3"
        items={[
          { label: 'Left', value: formatNumber(user.credits), hint: rules && takaOf(rules, user.credits) },
          { label: 'Used', value: formatNumber(user.credits_used), hint: pluralize(user.total_downloads, 'download') },
          { label: 'Paid', value: `৳${formatNumber(user.taka_paid)}`, hint: 'by bKash' },
        ]}
      />

      <AdjustForm user={user} onChanged={onChanged} />

      <section aria-labelledby="ledger-title">
        <h3 id="ledger-title" className="text-sm font-semibold text-white">
          Every change
        </h3>
        {ledger.error ? (
          <div className="mt-2">
            <QueryError message={ledger.error} onRetry={ledger.reload} />
          </div>
        ) : !ledger.data ? (
          <div className="mt-2">
            <SkeletonRows count={3} className="h-11" />
          </div>
        ) : ledger.data.items.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">
            Nothing yet. {rules && rules.free_credits > 0 && `The ${rules.free_credits} free credits are added when the account is first used.`}
          </p>
        ) : (
          <div className={`transition-opacity ${ledger.stale ? 'opacity-60' : ''}`} aria-busy={ledger.loading}>
            <Ledger items={ledger.data.items} />
            {ledger.data.total > PAGE_SIZE && (
              <Pagination
                className="mt-3"
                page={page}
                pageSize={PAGE_SIZE}
                total={ledger.data.total}
                onPageChange={setPage}
                disabled={ledger.loading}
                itemLabel="changes"
              />
            )}
          </div>
        )}
      </section>
    </div>
  )
}

function Ledger({ items }: { items: CreditEntry[] }) {
  return (
    <table className="mt-1 w-full text-left text-sm">
      <thead>
        <tr className={TABLE_HEAD}>
          <th scope="col" className="pr-3">
            What
          </th>
          <th scope="col" className="px-3 text-right">
            Credits
          </th>
          <th scope="col" className="pl-3 text-right">
            Left
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {items.map(entry => (
          <tr key={entry.id} className="align-top">
            <td className="py-2.5 pr-3">
              <span className="text-white">{KINDS[entry.kind] ?? entry.kind}</span>
              {entry.note && <span className="line-clamp-2 break-words text-xs text-slate-400">{entry.note}</span>}
              <span className="block text-xs text-slate-400">{formatDate(entry.created_at)}</span>
            </td>
            <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${entry.amount > 0 ? 'text-indigo-400' : 'text-white'}`}>
              {entry.amount > 0 ? '+' : '−'}
              {formatNumber(Math.abs(entry.amount))}
            </td>
            <td className="whitespace-nowrap py-2.5 pl-3 text-right tabular-nums text-slate-400">{formatNumber(entry.balance)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function AdjustForm({ user, onChanged }: { user: AdminUser; onChanged: (user: AdminUser) => void }) {
  const { invalidate, handleAuthError } = useAdmin()
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState<'add' | 'take' | null>(null)

  const change = async (direction: 'add' | 'take') => {
    setFailure(null)
    const credits = Number(amount)
    if (!/^\d{1,7}$/.test(amount.trim()) || credits < 1) {
      setError('Enter a whole number of credits.')
      return
    }
    if (direction === 'take' && credits > user.credits) {
      setError(`This account has only ${pluralize(user.credits, 'credit')}.`)
      return
    }
    setBusy(direction)
    try {
      const updated = await adminAdjustCredits(user.id, direction === 'add' ? credits : -credits, note.trim())
      toast.success(`${pluralize(credits, 'credit')} ${direction === 'add' ? 'added' : 'taken away'}`)
      setAmount('')
      setNote('')
      onChanged(updated)
      invalidate('credits', 'users')
    } catch (err) {
      if (!handleAuthError(err)) setFailure(apiErrorMessage(err, 'Could not change the credits.'))
    } finally {
      setBusy(null)
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void change('add')
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <h3 className="mb-2.5 text-sm font-semibold text-white">Add or take away credits</h3>
      <fieldset disabled={busy !== null} className="grid min-w-0 gap-3 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
        <Field htmlFor="adjust-amount" label="Credits" error={error}>
          <input
            id="adjust-amount"
            inputMode="numeric"
            autoComplete="off"
            placeholder="100"
            value={amount}
            onChange={event => {
              setAmount(event.target.value)
              setError(null)
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy('adjust-amount', error)}
            className="input-field tabular-nums"
          />
        </Field>
        <Field htmlFor="adjust-note" label="Note" optional>
          <input
            id="adjust-note"
            autoComplete="off"
            placeholder="The user sees this"
            value={note}
            maxLength={NOTE_MAX}
            onChange={event => setNote(event.target.value)}
            className="input-field"
          />
        </Field>
      </fieldset>
      {failure && (
        <Alert tone="danger" className="mt-3">
          {failure}
        </Alert>
      )}
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={busy !== null} className="btn-outline">
          {busy === 'add' && <Spinner size="sm" label={null} />}
          Add
        </button>
        <button type="button" disabled={busy !== null} onClick={() => void change('take')} className="btn-outline">
          {busy === 'take' && <Spinner size="sm" label={null} />}
          Take away
        </button>
      </div>
    </form>
  )
}
