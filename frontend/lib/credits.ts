'use client'
// frontend/lib/credits.ts
//
// Credits: what a video or a set of photos costs, the user's balance and
// top-ups by bKash, and the admin's side of it. The API decides and charges;
// the prices here only show the same sums before a download starts
// (backend/credits.py). The admin sets every figure in the panel.

import { useSyncExternalStore } from 'react'
import { API, type AdminUser, type CreditBalance, type Paginated } from './api'

export interface CreditRules {
  enabled: boolean
  free_credits: number
  credits_per_taka: number
  /** Videos and MP3s: `video_credits` for `video_minutes`, longer and shorter ones in proportion. */
  video_minutes: number
  video_credits: number
  /** Photos, also as ZIP or PDF: `photo_credits` for every started `photo_pages`. */
  photo_pages: number
  photo_credits: number
  min_topup_taka: number
  /** Missing in the public price list; '' while top-ups aren't offered. */
  bkash_number?: string
}

export type CreditEntryKind = 'welcome' | 'topup' | 'download' | 'refund' | 'adjust'

/** One change of a balance. */
export interface CreditEntry {
  id: string
  user_id: string
  kind: CreditEntryKind
  /** Negative when credits were taken. */
  amount: number
  /** The balance after it. */
  balance: number
  note: string
  created_at: string
}

export type TopupStatus = 'pending' | 'approved' | 'rejected'

/** A bKash payment a user reported. */
export interface Topup {
  id: string
  user_id: string | null
  identifier: string
  taka: number
  credits: number
  sender: string
  trx_id: string
  status: TopupStatus
  /** Why it was rejected. */
  note: string
  created_at: string
  decided_at: string | null
}

export interface CreditOverview extends CreditBalance {
  rules: CreditRules
  /** The last ten. */
  topups: Topup[]
}

/** What the backend starts with; shown until the real prices are here. */
export const DEFAULT_RULES: CreditRules = {
  enabled: true,
  free_credits: 100,
  credits_per_taka: 10,
  video_minutes: 5,
  video_credits: 10,
  photo_pages: 50,
  photo_credits: 10,
  min_topup_taka: 10,
}

// ── Prices ────────────────────────────────────────────────────────────────────

/** Lengths are rounded: a video of 2:03 still counts as two minutes. */
const GRACE_SECONDS = 5

/** In proportion to the length, for every started minute; one minute when it is unknown. */
export function videoCost(rules: CreditRules, seconds: number | null | undefined): number {
  const minutes = Math.max(1, Math.ceil(((seconds || 0) - GRACE_SECONDS) / 60))
  return Math.ceil((minutes * rules.video_credits) / rules.video_minutes)
}

export function photoCost(rules: CreditRules, count: number): number {
  return count > 0 ? Math.ceil(count / rules.photo_pages) * rules.photo_credits : 0
}

/** Credits in taka: "৳3", "৳0.50". */
export function takaOf(rules: CreditRules, credits: number): string {
  const taka = credits / rules.credits_per_taka
  return `৳${Number.isInteger(taka) ? taka.toLocaleString('en-US') : taka.toFixed(2)}`
}

export function creditsBn(count: number): string {
  return `${count.toLocaleString('en-US')} Credit`
}

// The price list is the same for everyone and rarely changes: asked for once per visit.
let rules: CreditRules = DEFAULT_RULES
let asked = false
const listeners = new Set<() => void>()

function keepRules(next: CreditRules): void {
  rules = { ...DEFAULT_RULES, ...next }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!asked) {
    asked = true
    API.get<CreditRules>('/credits/prices')
      .then(({ data }) => keepRules(data))
      .catch(() => {
        asked = false // the next page asks again
      })
  }
  return () => listeners.delete(listener)
}

/** The current prices (the usual ones until the API has answered). */
export function useCreditRules(): CreditRules {
  return useSyncExternalStore(subscribe, () => rules, () => DEFAULT_RULES)
}

// ── The user's side ───────────────────────────────────────────────────────────

/** GET /credits — prices, balance and recent top-ups. 404 when credits are off. */
export async function getCredits(): Promise<CreditOverview> {
  const { data } = await API.get<CreditOverview>('/credits')
  keepRules(data.rules)
  return data
}

/** GET /credits/history — every change of the balance, newest first. */
export async function getCreditHistory(page = 1, pageSize = 10): Promise<Paginated<CreditEntry>> {
  const { data } = await API.get<Paginated<CreditEntry>>('/credits/history', { params: { page, page_size: pageSize } })
  return data
}

/** POST /credits/topups — report a bKash payment; the admin checks it. */
export async function reportTopup(body: { taka: number; sender: string; trx_id: string }): Promise<Topup> {
  const { data } = await API.post<{ topup: Topup }>('/credits/topups', body)
  return data.topup
}

// ── The admin's side ──────────────────────────────────────────────────────────

export interface AdminCredits {
  rules: CreditRules
  totals: { balance: number; used: number; taka: number; pending_topups: number }
  today: { used: number; taka: number }
  last_30_days: { used: number; taka: number }
  /** Last 14 days, oldest first. */
  daily: { date: string; used: number; taka: number }[]
  top_users: AdminUser[]
}

export async function adminCredits(): Promise<AdminCredits> {
  const { data } = await API.get<AdminCredits>('/admin/credits')
  return data
}

export async function adminSaveCreditRules(body: CreditRules): Promise<CreditRules> {
  const { data } = await API.put<{ rules: CreditRules }>('/admin/credits/rules', body)
  return data.rules
}

export async function adminListTopups(query: {
  status?: TopupStatus | 'all'
  user_id?: string
  q?: string
  page?: number
  page_size?: number
}): Promise<Paginated<Topup>> {
  const { data } = await API.get<Paginated<Topup>>('/admin/topups', { params: query })
  return data
}

/** `taka`: what really arrived, when it isn't what the user wrote. */
export async function adminApproveTopup(id: string, taka?: number): Promise<{ pending: number }> {
  const { data } = await API.post<{ pending: number }>(
    `/admin/topups/${encodeURIComponent(id)}/approve`,
    taka === undefined ? {} : { taka },
  )
  return data
}

export async function adminRejectTopup(id: string, note: string): Promise<{ pending: number }> {
  const { data } = await API.post<{ pending: number }>(`/admin/topups/${encodeURIComponent(id)}/reject`, { note })
  return data
}

/** GET /admin/users/{id}/credits — one account's ledger, newest first. */
export async function adminUserLedger(id: string, page = 1, pageSize = 10): Promise<Paginated<CreditEntry>> {
  const { data } = await API.get<Paginated<CreditEntry>>(`/admin/users/${encodeURIComponent(id)}/credits`, {
    params: { page, page_size: pageSize },
  })
  return data
}

/** POST /admin/users/{id}/credits — add (or, when negative, take away) credits by hand. */
export async function adminAdjustCredits(id: string, amount: number, note: string): Promise<AdminUser> {
  const { data } = await API.post<{ user: AdminUser }>(`/admin/users/${encodeURIComponent(id)}/credits`, { amount, note })
  return data.user
}
