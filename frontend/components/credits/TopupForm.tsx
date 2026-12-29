'use client'
// components/credits/TopupForm.tsx
//
// Paying for credits: send money with the bKash app to our number, then
// report the transaction ID here. The admin compares it with the bKash
// statement; the credits arrive when that is done. Used on /credits and in
// the "not enough credits" dialog of the download page.

import { useState, type FormEvent } from 'react'
import { Copy } from 'lucide-react'
import { Alert, Field, Spinner, describedBy, useToast } from '@/components/ui'
import { apiErrorMessage } from '@/lib/api'
import { CONTACT } from '@/lib/contact'
import { creditsBn, reportTopup, type CreditRules, type Topup } from '@/lib/credits'
import { formatPhone } from '@/lib/format'
import { bnError } from '@/lib/serverText'
import { validatePhone } from '@/lib/validation'

const MAX_TAKA = 25_000

interface Errors {
  taka?: string | null
  sender?: string | null
  trx?: string | null
}

export function TopupForm({ rules, onSent }: { rules: CreditRules; onSent: (topup: Topup) => void }) {
  const toast = useToast()
  const least = rules.min_topup_taka
  const [taka, setTaka] = useState(String(Math.max(least, 20)))
  const [sender, setSender] = useState('')
  const [trx, setTrx] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  if (!rules.bkash_number) {
    return (
      <Alert tone="info" title="অনলাইনে টাকা নেওয়া এখনো শুরু হয়নি">
        ক্রেডিট লাগলে{' '}
        <a href={CONTACT.whatsappLink} target="_blank" rel="noopener noreferrer" className="text-link">
          WhatsApp-এ জানান
        </a>
        , আমরা যোগ করে দেব।
      </Alert>
    )
  }

  const amount = /^\d+$/.test(taka.trim()) ? Number(taka) : 0
  const choices = [1, 2, 5, 10].map(times => times * least)

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(rules.bkash_number ?? '')
      toast.success('নম্বর কপি হয়েছে')
    } catch {
      toast.info('নম্বরটি চেপে ধরে কপি করুন')
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    const phone = validatePhone(sender)
    const code = trx.replace(/\s+/g, '').toUpperCase()
    const found: Errors = {
      taka: amount < least ? `সর্বনিম্ন ${least} টাকা।` : amount > MAX_TAKA ? 'একবারে সর্বোচ্চ 25,000 টাকা।' : null,
      sender: phone.ok ? null : bnError(phone.error),
      trx: /^[A-Z0-9]{8,12}$/.test(code) ? null : 'বিকাশের মেসেজে TrxID-র পরের অক্ষর-সংখ্যাগুলো লিখুন, যেমন BGR4K7M2QX।',
    }
    setErrors(found)
    setFailure(null)
    const wrong = found.taka ? 'topup-taka' : found.sender ? 'topup-sender' : found.trx ? 'topup-trx' : null
    if (wrong || !phone.ok) {
      document.getElementById(wrong ?? 'topup-sender')?.focus()
      return
    }
    setSending(true)
    try {
      const topup = await reportTopup({ taka: amount, sender: phone.value, trx_id: code })
      setTrx('')
      onSent(topup)
    } catch (err) {
      setFailure(apiErrorMessage(err, 'জমা দেওয়া যায়নি। আবার চেষ্টা করুন।'))
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-band px-4 py-3">
        <p className="min-w-0 text-sm text-slate-400">
          বিকাশ অ্যাপে এই নম্বরে <span className="text-slate-200">Send Money</span> করুন
          <span className="mt-0.5 block select-all text-xl font-semibold tabular-nums text-white">{formatPhone(rules.bkash_number)}</span>
        </p>
        <button type="button" onClick={() => void copyNumber()} className="btn-outline flex-shrink-0">
          <Copy className="h-4 w-4" aria-hidden="true" />
          কপি
        </button>
      </div>

      <div className="mt-5 space-y-4">
        <Field htmlFor="topup-taka" label="কত টাকা পাঠিয়েছেন" error={errors.taka}>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="grid grid-cols-4 gap-2 sm:flex">
              {choices.map(choice => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={amount === choice}
                  onClick={() => {
                    setTaka(String(choice))
                    setErrors(all => ({ ...all, taka: null }))
                  }}
                  className={`btn-outline tabular-nums sm:!px-3.5 ${amount === choice ? '!border-indigo-400 !bg-indigo-950 !text-indigo-400' : ''}`}
                >
                  ৳{choice}
                </button>
              ))}
            </div>
            <div className="relative min-w-0 flex-1">
              <input
                id="topup-taka"
                inputMode="numeric"
                autoComplete="off"
                value={taka}
                onChange={event => setTaka(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                aria-invalid={errors.taka ? true : undefined}
                aria-describedby={describedBy('topup-taka', errors.taka)}
                className="input-field pr-28 tabular-nums"
              />
              <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm tabular-nums text-slate-400">
                = {creditsBn(amount * rules.credits_per_taka)}
              </span>
            </div>
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field htmlFor="topup-sender" label="যে নম্বর থেকে পাঠিয়েছেন" error={errors.sender}>
            <input
              id="topup-sender"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="01XXXXXXXXX"
              value={sender}
              onChange={event => setSender(event.target.value)}
              aria-invalid={errors.sender ? true : undefined}
              aria-describedby={describedBy('topup-sender', errors.sender)}
              className="input-field tabular-nums"
            />
          </Field>
          <Field htmlFor="topup-trx" label="TrxID" error={errors.trx}>
            <input
              id="topup-trx"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="BGR4K7M2QX"
              value={trx}
              onChange={event => setTrx(event.target.value)}
              aria-invalid={errors.trx ? true : undefined}
              aria-describedby={describedBy('topup-trx', errors.trx)}
              className="input-field uppercase tabular-nums placeholder:normal-case"
            />
          </Field>
        </div>
      </div>

      <div aria-live="polite" className="mt-4 empty:hidden">
        {failure && <Alert tone="danger">{failure}</Alert>}
      </div>

      <button type="submit" disabled={sending} className="btn-primary mt-5 w-full sm:w-auto">
        {sending && <Spinner size="sm" label={null} />}
        {sending ? 'জমা হচ্ছে…' : 'জমা দিন'}
      </button>
      <p className="mt-3 text-[13px] leading-relaxed text-slate-400">
        আমরা বিকাশের হিসাবের সাথে মিলিয়ে দেখে ক্রেডিট যোগ করি। আগে টাকা পাঠান, তারপর এখানে জমা দিন।
      </p>
    </form>
  )
}

export default TopupForm
