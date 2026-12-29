'use client'
// components/admin/CreditSettings.tsx
//
// Prices, free credits and the bKash number (one setting on the server).
// Everything applies at once: to the price list, the credits page and the
// next download.

import { useState, type FormEvent, type ReactNode } from 'react'
import { Alert, Spinner, useConfirm, useToast } from '@/components/ui'
import { apiErrorMessage } from '@/lib/api'
import { adminSaveCreditRules, takaOf, videoCost, type CreditRules } from '@/lib/credits'
import { formatNumber, pluralize } from '@/lib/format'
import { useAdmin } from './AdminContext'
import { Card } from './parts'

type NumberKey = Exclude<keyof CreditRules, 'enabled' | 'bkash_number'>
type Draft = Record<NumberKey, string> & { bkash_number: string }

const LOWEST: Record<NumberKey, number> = {
  free_credits: 0,
  credits_per_taka: 1,
  video_minutes: 1,
  video_credits: 0,
  photo_pages: 1,
  photo_credits: 0,
  min_topup_taka: 1,
}
const NUMBER_KEYS = Object.keys(LOWEST) as NumberKey[]

function draftOf(rules: CreditRules): Draft {
  return {
    ...(Object.fromEntries(NUMBER_KEYS.map(key => [key, String(rules[key])])) as Record<NumberKey, string>),
    bkash_number: rules.bkash_number ?? '',
  }
}

/** The form's figures as rules, or null while one of them isn't a usable number. */
function rulesOf(draft: Draft, enabled: boolean): CreditRules | null {
  const numbers = {} as Record<NumberKey, number>
  for (const key of NUMBER_KEYS) {
    const text = draft[key].trim()
    if (!/^\d{1,6}$/.test(text) || Number(text) < LOWEST[key]) return null
    numbers[key] = Number(text)
  }
  return { ...numbers, enabled, bkash_number: draft.bkash_number.trim() }
}

export function CreditSettings({ rules: initial }: { rules: CreditRules }) {
  const { invalidate, handleAuthError } = useAdmin()
  const toast = useToast()
  const confirm = useConfirm()
  // As saved last.
  const [rules, setRules] = useState(initial)
  const [draft, setDraft] = useState<Draft>(() => draftOf(initial))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const next = rulesOf(draft, rules.enabled)
  const phone = draft.bkash_number.trim()
  const phoneError = phone && !/^(\+?88)?01\d{9}$/.test(phone.replace(/[\s-]/g, '')) ? 'Enter a Bangladeshi mobile number.' : null
  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(rules))

  const save = async (body: CreditRules, done: string) => {
    setSaving(true)
    setError(null)
    try {
      const saved = await adminSaveCreditRules(body)
      setRules(saved)
      setDraft(draftOf(saved))
      toast.success(done)
      invalidate('credits', 'settings', 'users')
    } catch (err) {
      if (!handleAuthError(err)) setError(apiErrorMessage(err, 'Could not save the prices.'))
    } finally {
      setSaving(false)
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!next) {
      setError('Every figure must be a whole number.')
      return
    }
    if (phoneError) {
      setError(phoneError)
      return
    }
    void save(next, 'Prices saved')
  }

  const toggle = async () => {
    if (rules.enabled) {
      const ok = await confirm({
        title: 'Switch credits off?',
        message: 'Downloads become free within the daily limits, and nobody can send payments. Everyone keeps the credits they have.',
        confirmLabel: 'Switch off',
        tone: 'warning',
      })
      if (!ok) return
    }
    await save({ ...rules, enabled: !rules.enabled }, rules.enabled ? 'Credits are off' : 'Credits are on')
  }

  const figure = (key: NumberKey, label: string) => (
    <input
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      value={draft[key]}
      disabled={saving}
      onChange={event => {
        setDraft(current => ({ ...current, [key]: event.target.value }))
        setError(null)
      }}
      aria-invalid={!/^\d{1,6}$/.test(draft[key].trim()) || Number(draft[key]) < LOWEST[key] ? true : undefined}
      className="input-field !w-16 !px-3 text-right tabular-nums"
    />
  )

  return (
    <Card
      title="Credits and bKash"
      description={rules.enabled ? 'Downloads are paid with credits.' : 'Credits are off: downloads are free within the daily limits.'}
      actions={
        <button type="button" onClick={() => void toggle()} disabled={saving} className="btn-outline">
          {rules.enabled ? 'Switch off' : 'Switch on'}
        </button>
      }
    >
      {rules.enabled && (
        <form onSubmit={onSubmit} noValidate>
          <div className="border-t border-line">
            <Row label="Your bKash number" hint={phoneError ?? 'Users send the money here with Send Money.'} bad={Boolean(phoneError)} htmlFor="credits-bkash">
              <input
                id="credits-bkash"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="01XXXXXXXXX"
                value={draft.bkash_number}
                disabled={saving}
                onChange={event => {
                  setDraft(current => ({ ...current, bkash_number: event.target.value }))
                  setError(null)
                }}
                aria-invalid={phoneError ? true : undefined}
                className="input-field sm:!w-52 tabular-nums"
              />
            </Row>
            <Row label="Free for a new user" hint={next && videosFor(next)}>
              {figure('free_credits', 'Free credits for a new user')} credits
            </Row>
            <Row label="1 taka buys" hint={next && `৳${next.min_topup_taka} buys ${formatNumber(next.min_topup_taka * next.credits_per_taka)} credits.`}>
              {figure('credits_per_taka', 'Credits for 1 taka')} credits
            </Row>
            <Row label="Smallest payment">
              {figure('min_topup_taka', 'Smallest payment in taka')} taka
            </Row>
            <Row
              label="Videos and MP3"
              hint={next && `A 10-minute video costs ${pluralize(videoCost(next, 600), 'credit')} (${takaOf(next, videoCost(next, 600))}). A started block counts in full.`}
            >
              {figure('video_credits', 'Credits for a block of video')} credits for every {figure('video_minutes', 'Minutes in a block of video')} minutes
            </Row>
            <Row label="Photos, ZIP and PDF" hint={next && `One photo or ${next.photo_pages} photos: ${takaOf(next, next.photo_credits)}.`}>
              {figure('photo_credits', 'Credits for a block of photos')} credits for every {figure('photo_pages', 'Photos in a block')} photos
            </Row>
          </div>
          {error && (
            <Alert tone="danger" className="mb-4">
              {error}
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <button type="submit" disabled={saving || !changed} className="btn-primary btn-sm">
              {saving && <Spinner size="sm" label={null} />}
              {saving ? 'Saving…' : 'Save'}
            </button>
            {changed && !saving && (
              <button
                type="button"
                onClick={() => {
                  setDraft(draftOf(rules))
                  setError(null)
                }}
                className="btn-ghost"
              >
                Undo
              </button>
            )}
          </div>
        </form>
      )}
    </Card>
  )
}

function videosFor(rules: CreditRules): string {
  if (!rules.video_credits) return 'Videos are free at these prices.'
  const videos = Math.floor(rules.free_credits / rules.video_credits)
  return `Enough for ${pluralize(videos, 'video')} of up to ${pluralize(rules.video_minutes, 'minute')}.`
}

interface RowProps {
  label: string
  hint?: ReactNode
  /** The hint reports a mistake. */
  bad?: boolean
  htmlFor?: string
  children: ReactNode
}

function Row({ label, hint, bad, htmlFor, children }: RowProps) {
  return (
    <div className="grid gap-x-6 gap-y-2 border-b border-line py-3.5 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] sm:items-center">
      <div>
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-sm font-medium text-white">
            {label}
          </label>
        ) : (
          <p className="text-sm font-medium text-white">{label}</p>
        )}
        {hint && <p className={`mt-0.5 text-[13px] ${bad ? 'text-red-300' : 'text-slate-400'}`}>{hint}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">{children}</div>
    </div>
  )
}
