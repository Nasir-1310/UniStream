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
    [`প্রতি ${rules.video_minutes} মিনিট ভিডিও বা MP3`, 'যেকোনো কোয়ালিটি, 4K-ও একই', rules.video_credits],
    [`প্রতি ${rules.photo_pages}টি ছবি বা PDF পেজ`, 'আলাদা ফাইল, ZIP বা PDF', rules.photo_credits],
  ]
  return (
    <table className="table-plain">
      <thead>
        <tr>
          <th scope="col">ডাউনলোড</th>
          <th scope="col" className={DOWN}>
            ক্রেডিট
          </th>
          <th scope="col" className={DOWN}>
            টাকা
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
            <span className="font-medium text-white">লিংক দেখা, বাতিল বা ব্যর্থ ডাউনলোড</span>
          </td>
          <td className={`${DOWN} text-white`}>0</td>
          <td className={`${DOWN} text-white`}>ফ্রি</td>
        </tr>
      </tbody>
    </table>
  )
}

const KINDS = {
  video: { label: 'ভিডিও', unit: 'মিনিট', max: 180, start: 12 },
  photo: { label: 'ছবি / PDF', unit: 'টি ছবি', max: 300, start: 40 },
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
      <h3 className="text-base font-semibold text-white">কত লাগবে?</h3>
      <div role="group" aria-label="কী নামাবেন" className="tabs mt-1">
        {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map(key => (
          <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)}>
            {KINDS[key].label}
          </button>
        ))}
      </div>
      <label htmlFor={id} className="mt-5 flex items-baseline justify-between text-sm text-slate-400">
        <span>{kind === 'video' ? 'ভিডিওর দৈর্ঘ্য' : 'কয়টি ছবি'}</span>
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
              দাম
            </h2>
            <p className="mt-3 max-w-xl text-base leading-relaxed">
              {free > 0 && (
                <>
                  নতুন অ্যাকাউন্টে <strong className="font-semibold text-white">{creditsBn(free)}</strong> ফ্রি।{' '}
                </>
              )}
              এরপর যতটুকু নামাবেন ততটুকুর দাম। {takaOf(rules, rules.credits_per_taka * rules.min_topup_taka)} ={' '}
              {creditsBn(rules.credits_per_taka * rules.min_topup_taka)}, কোনো মাসিক ফি নেই, মেয়াদও নেই।
            </p>
            <div className="mt-6">
              <PriceTable rules={rules} />
            </div>
            <p className="mt-6 border-t border-line pt-5 text-[15px] leading-relaxed">
              <strong className="font-semibold text-white">টাকা ভরা:</strong> আমাদের বিকাশ নম্বরে Send Money করে TrxID জমা দিন।
              অ্যাডমিন মিলিয়ে দেখলে অ্যাকাউন্টে ক্রেডিট যোগ হয়।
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
