'use client'
// components/home/Pricing.tsx
//
// What a download costs, with a small calculator, and how to pay by bKash.
// Every figure comes from the admin's settings (lib/credits.ts). Used on the
// home page and, without the calculator's heading, on /credits.

import { useId, useState } from 'react'
import { DEFAULT_RULES, creditsBn, photoCost, takaOf, videoCost, type CreditRules } from '@/lib/credits'

const DOWN = 'whitespace-nowrap !text-right tabular-nums'

export function PriceTable({ rules }: { rules: CreditRules }) {
  const rows: [string, string, number][] = [
    [`Video / MP3, প্রতি ${rules.video_minutes} মিনিট`, 'দৈর্ঘ্য অনুযায়ী আনুপাতিক হারে, সব Quality-তে একই মূল্য', rules.video_credits],
    [`Photo / PDF, প্রতি ${rules.photo_pages}টি`, 'আলাদা File, ZIP অথবা PDF', rules.photo_credits],
  ]
  return (
    <table className="table-plain">
      <thead>
        <tr>
          <th scope="col">Download</th>
          <th scope="col" className={DOWN}>
            Credit
          </th>
          <th scope="col" className={DOWN}>
            BDT
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([what, detail, cost]) => (
          <tr key={what}>
            <td>
              <span className="font-medium text-white">{what}</span>
              <span className="block text-sm text-slate-400">{detail}</span>
            </td>
            <td className={`${DOWN} text-white`}>{cost}</td>
            <td className={`${DOWN} text-white`}>{takaOf(rules, cost)}</td>
          </tr>
        ))}
        <tr>
          <td>
            <span className="font-medium text-white">Preview, বাতিল বা অসম্পূর্ণ Download</span>
          </td>
          <td className={`${DOWN} text-white`}>0</td>
          <td className={`${DOWN} text-white`}>Free</td>
        </tr>
      </tbody>
    </table>
  )
}

const KINDS = {
  video: { label: 'Video', unit: 'মিনিট', max: 180, start: 12 },
  photo: { label: 'Photo / PDF', unit: 'টি ছবি', max: 300, start: 40 },
} as const

/** "How much for a video of n minutes?" */
export function PriceCalculator({ rules = DEFAULT_RULES }: { rules?: CreditRules }) {
  const [kind, setKind] = useState<keyof typeof KINDS>('video')
  const [amounts, setAmounts] = useState({ video: KINDS.video.start as number, photo: KINDS.photo.start as number })
  const id = useId()
  const { unit, max } = KINDS[kind]
  const amount = amounts[kind]
  const cost = kind === 'video' ? videoCost(rules, amount * 60) : photoCost(rules, amount)

  return (
    <div className="surface-card p-5 sm:p-6">
      <h3 className="text-base font-semibold text-white">Price Calculator</h3>
      <div role="group" aria-label="Download-এর ধরন" className="tabs mt-1">
        {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map(key => (
          <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)}>
            {KINDS[key].label}
          </button>
        ))}
      </div>
      <label htmlFor={id} className="mt-5 flex items-baseline justify-between text-sm text-slate-400">
        <span>{kind === 'video' ? 'Video-র দৈর্ঘ্য' : 'ছবির সংখ্যা'}</span>
        <span className="text-base font-semibold tabular-nums text-white">
          {amount}
          {kind === 'video' ? ' ' : ''}
          {unit}
        </span>
      </label>
      <input
        id={id}
        type="range"
        min={1}
        max={max}
        value={amount}
        onChange={event => setAmounts(all => ({ ...all, [kind]: Number(event.target.value) }))}
        className="mt-2 h-6 w-full cursor-pointer accent-[#0a7a52]"
      />
      <p className="mt-4 flex items-baseline justify-between border-t border-line pt-4" aria-live="polite">
        <span className="text-2xl font-semibold tabular-nums text-white">{creditsBn(cost)}</span>
        <span className="text-lg tabular-nums text-slate-300">{takaOf(rules, cost)}</span>
      </p>
    </div>
  )
}

export function PricingSection({ rules }: { rules: CreditRules }) {
  const free = rules.free_credits
  return (
    <section id="price" aria-labelledby="price-title" className="scroll-mt-16 border-t border-line">
      <div className="container-page section-y">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-20">
          <div>
            <h2 id="price-title" className="section-title">
              Pricing
            </h2>
            <p className="mt-3 max-w-xl text-base leading-relaxed">
              {free > 0 && (
                <>
                  প্রতিটি নতুন Account-এ <strong className="font-semibold text-white">{creditsBn(free)}</strong> Free।{' '}
                </>
              )}
              bKash-এ {takaOf(rules, rules.credits_per_taka * rules.min_topup_taka)} Send Money করলে পাবেন{' '}
              <strong className="font-semibold text-white">{creditsBn(rules.credits_per_taka * rules.min_topup_taka)}</strong>।
              কোনো মাসিক চার্জ নেই, Credit-এর কোনো মেয়াদও নেই।
            </p>
            <div className="mt-6">
              <PriceTable rules={rules} />
            </div>
            <p className="mt-6 border-t border-line pt-5 text-[15px] leading-relaxed">
              <strong className="font-semibold text-white">Recharge:</strong> আমাদের bKash নম্বরে Send Money করে TrxID জমা দিন।
              Payment যাচাইয়ের পর Credit আপনার Account-এ যুক্ত হবে।
            </p>
          </div>
          <div className="lg:pt-2">
            <PriceCalculator rules={rules} />
          </div>
        </div>
      </div>
    </section>
  )
}
