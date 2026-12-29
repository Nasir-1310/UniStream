'use client'
// frontend/app/credits/page.tsx
//
// The signed-in user's credits: the balance, topping up by bKash, what
// became of earlier payments, the prices and every change so far.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { TopupForm } from '@/components/credits/TopupForm'
import { PriceTable } from '@/components/home/Pricing'
import { Alert, Badge, PageLoader, useToast, type BadgeTone } from '@/components/ui'
import { apiErrorMessage, apiErrorStatus, type Paginated } from '@/lib/api'
import { getCachedUser, useSession } from '@/lib/auth'
import {
  creditsBn,
  getCreditHistory,
  getCredits,
  takaOf,
  type CreditEntry,
  type CreditEntryKind,
  type CreditOverview,
  type Topup,
  type TopupStatus,
} from '@/lib/credits'
import { formatDateBn, formatNumber } from '@/lib/format'

const PAGE_SIZE = 10
/** While a payment waits for the admin: look again this often. */
const WAITING_POLL_MS = 30_000

export default function CreditsPage() {
  const { user, loading, error, refresh, setUser } = useSession({ required: true })
  const [overview, setOverview] = useState<CreditOverview | null>(null)
  const [history, setHistory] = useState<Paginated<CreditEntry> | null>(null)
  const [page, setPage] = useState(1)
  const [failure, setFailure] = useState<{ text: string; off: boolean } | null>(null)
  const signedIn = Boolean(user)

  const load = useCallback(async () => {
    try {
      const [next, entries] = await Promise.all([getCredits(), getCreditHistory(page, PAGE_SIZE)])
      setOverview(next)
      setHistory(entries)
      setFailure(null)
      // The menu shows the balance too.
      const latest = getCachedUser()
      if (latest?.credits && latest.credits.balance !== next.balance) {
        setUser({ ...latest, credits: { balance: next.balance, used: next.used } })
      }
    } catch (err) {
      setFailure({
        text: apiErrorMessage(err, 'হিসাব আনা যায়নি। আবার চেষ্টা করুন।'),
        off: apiErrorStatus(err) === 404,
      })
    }
  }, [page, setUser])

  useEffect(() => {
    if (!signedIn) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set when the answer is here
    void load()
  }, [signedIn, load])

  const waiting = overview?.topups.some(topup => topup.status === 'pending') ?? false
  useEffect(() => {
    if (!waiting) return
    const look = () => {
      if (document.visibilityState === 'visible') void load()
    }
    const timer = window.setInterval(look, WAITING_POLL_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [waiting, load])

  let content
  if (failure && !overview) {
    content = failure.off ? (
      <p className="text-[15px] leading-relaxed">
        এখন ক্রেডিট ছাড়াই ডাউনলোড করা যায়।{' '}
        <Link href="/download" className="text-link">
          ডাউনলোড পেজে যান
        </Link>
      </p>
    ) : (
      <div className="max-w-md">
        <Alert tone="danger">{failure.text}</Alert>
        <RetryButton onClick={() => void load()} />
      </div>
    )
  } else if (!user && error && !loading) {
    content = (
      <div className="max-w-md">
        <Alert tone="danger" title="আপনার অ্যাকাউন্ট লোড করা যায়নি">
          {error}
        </Alert>
        <RetryButton onClick={() => refresh().catch(() => undefined)} />
      </div>
    )
  } else if (!overview) {
    content = <PageLoader label="হিসাব আনা হচ্ছে…" />
  } else {
    content = <Credits overview={overview} history={history} page={page} onPage={setPage} onChanged={() => void load()} />
  }

  return (
    <div className="flex min-h-svh flex-col">
      <Navbar />
      <main id="main" className="container-page flex-1 py-8 sm:py-12">
        <h1 className="text-[1.625rem] font-semibold text-white sm:text-3xl">ক্রেডিট</h1>
        <div className="mt-6">{content}</div>
      </main>
      <Footer />
    </div>
  )
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn-primary mt-4">
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      আবার চেষ্টা করুন
    </button>
  )
}

interface CreditsProps {
  overview: CreditOverview
  history: Paginated<CreditEntry> | null
  page: number
  onPage: (page: number) => void
  onChanged: () => void
}

function Credits({ overview, history, page, onPage, onChanged }: CreditsProps) {
  const toast = useToast()
  const { rules, balance, used, topups } = overview
  const minutes = rules.video_credits ? Math.floor(balance / rules.video_credits) * rules.video_minutes : 0

  function sent(topup: Topup) {
    toast.success('জমা হয়েছে', { description: `মিলিয়ে দেখা হলে ${creditsBn(topup.credits)} যোগ হবে।` })
    onChanged()
  }

  return (
    <>
      <dl className="flex flex-wrap gap-x-14 gap-y-5 border-y border-line py-6">
        <div>
          <dt className="text-sm text-slate-400">এখন আছে</dt>
          <dd className="mt-0.5 text-4xl font-semibold tabular-nums text-white">{formatNumber(balance)}</dd>
          <dd className="mt-1 text-sm text-slate-400">
            {takaOf(rules, balance)}
            {minutes > 0 && ` · ${formatNumber(minutes)} মিনিট ভিডিওর সমান`}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-slate-400">এ পর্যন্ত খরচ</dt>
          <dd className="mt-0.5 text-4xl font-semibold tabular-nums text-white">{formatNumber(used)}</dd>
          <dd className="mt-1 text-sm text-slate-400">{takaOf(rules, used)}</dd>
        </div>
      </dl>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-20">
        <section aria-labelledby="topup-title">
          <h2 id="topup-title" className="text-xl font-semibold text-white">
            বিকাশে টপ-আপ
          </h2>
          <p className="mb-5 mt-1 text-[15px]">
            {takaOf(rules, rules.credits_per_taka * rules.min_topup_taka)} ={' '}
            {creditsBn(rules.credits_per_taka * rules.min_topup_taka)}। মেয়াদ নেই।
          </p>
          <TopupForm rules={rules} onSent={sent} />
        </section>

        <section aria-labelledby="prices-title">
          <h2 id="prices-title" className="text-xl font-semibold text-white">
            কিসে কত লাগে
          </h2>
          <div className="mt-3">
            <PriceTable rules={rules} />
          </div>
        </section>
      </div>

      {topups.length > 0 && <Topups topups={topups} />}
      {history && <History history={history} page={page} onPage={onPage} />}
    </>
  )
}

const TOPUP_STATUS: Record<TopupStatus, { tone: BadgeTone; label: string }> = {
  pending: { tone: 'warning', label: 'যাচাই হচ্ছে' },
  approved: { tone: 'success', label: 'যোগ হয়েছে' },
  rejected: { tone: 'danger', label: 'গ্রহণ হয়নি' },
}

function Topups({ topups }: { topups: Topup[] }) {
  return (
    <section aria-labelledby="payments-title" className="mt-14">
      <h2 id="payments-title" className="text-xl font-semibold text-white">
        পাঠানো টাকা
      </h2>
      <ul className="mt-3">
        {topups.map(topup => {
          const status = TOPUP_STATUS[topup.status]
          return (
            <li key={topup.id} className="flex items-start justify-between gap-4 border-t border-line py-3.5">
              <div className="min-w-0">
                <p className="font-medium tabular-nums text-white">
                  ৳{formatNumber(topup.taka)} <span className="font-normal text-slate-400">= {creditsBn(topup.credits)}</span>
                </p>
                <p className="text-sm text-slate-400">
                  TrxID {topup.trx_id} · <span className="inline-block">{formatDateBn(topup.created_at)}</span>
                </p>
                {topup.status === 'rejected' && topup.note && <p className="mt-1 text-sm text-red-300">কারণ: {topup.note}</p>}
              </div>
              <Badge tone={status.tone} dot size="md" className="mt-0.5 flex-shrink-0">
                {status.label}
              </Badge>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const ENTRY: Record<CreditEntryKind, string> = {
  welcome: 'নতুন অ্যাকাউন্টের ফ্রি ক্রেডিট',
  topup: 'টপ-আপ',
  download: 'ডাউনলোড',
  refund: 'ফেরত',
  adjust: 'অ্যাডমিন বদলেছেন',
}

/** "16 photos (PDF) · Title" and "Photo · Title", as the API writes them, in Bangla. */
function entryNote(note: string): string {
  return note.replace(/^(\d+) photos?\b/, '$1টি ছবি').replace(/^Photo\b/, 'ছবি')
}

function History({ history, page, onPage }: { history: Paginated<CreditEntry>; page: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(history.total / PAGE_SIZE))
  return (
    <section aria-labelledby="history-title" className="mt-14">
      <h2 id="history-title" className="text-xl font-semibold text-white">
        হিসাব
      </h2>
      {history.items.length === 0 ? (
        <p className="mt-3 border-t border-line py-4 text-[15px] text-slate-400">এখনো কোনো লেনদেন নেই।</p>
      ) : (
        <table className="table-plain mt-3">
          <thead>
            <tr>
              <th scope="col">কী</th>
              <th scope="col" className="max-sm:hidden">
                কখন
              </th>
              <th scope="col" className="!text-right">
                ক্রেডিট
              </th>
              <th scope="col" className="!text-right">
                বাকি
              </th>
            </tr>
          </thead>
          <tbody>
            {history.items.map(entry => (
              <tr key={entry.id}>
                <td className="min-w-0">
                  <span className="text-white">{ENTRY[entry.kind] ?? entry.kind}</span>
                  {entry.note && <span className="line-clamp-2 break-words text-sm text-slate-400">{entryNote(entry.note)}</span>}
                  <span className="block text-sm text-slate-400 sm:hidden">{formatDateBn(entry.created_at)}</span>
                </td>
                <td className="whitespace-nowrap text-slate-400 max-sm:hidden">{formatDateBn(entry.created_at)}</td>
                <td className={`whitespace-nowrap text-right tabular-nums ${entry.amount > 0 ? 'text-indigo-400' : 'text-white'}`}>
                  {entry.amount > 0 ? '+' : '−'}
                  {formatNumber(Math.abs(entry.amount))}
                </td>
                <td className="whitespace-nowrap text-right tabular-nums text-slate-400">{formatNumber(entry.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <nav aria-label="হিসাবের পাতা" className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4 text-sm text-slate-400">
          <span className="tabular-nums">
            পাতা {page} / {pages}
          </span>
          <span className="flex gap-2">
            <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1} className="btn-outline">
              আগের
            </button>
            <button type="button" onClick={() => onPage(page + 1)} disabled={page >= pages} className="btn-outline">
              পরের
            </button>
          </span>
        </nav>
      )}
    </section>
  )
}
