'use client'
// components/download/QuotaLine.tsx
//
// Today's allowance on the download page while credits are off: how many
// downloads are left and when the count starts again (in the app's timezone,
// not the browser's).

import type { Usage } from '@/lib/api'
import { formatNumber, formatTime, formatTimeUntilBn } from '@/lib/format'

export function timezoneLabel(tz: string): string {
  return tz === 'Asia/Dhaka' ? '(বাংলাদেশ সময়)' : tz.replace(/_/g, ' ')
}

/** "12:00 am Bangladesh time" — when today's count starts again. */
export function resetTimeText(usage: Usage): string {
  return `${formatTime(usage.resets_at, usage.timezone)} ${timezoneLabel(usage.timezone)}`
}

export interface QuotaLineProps {
  usage: Usage
  /** Current time from useClock(); 0 until known. */
  now: number
  /** Limit reached: "Download Limit বাড়ান" (opens the subscription contact). */
  onMore: () => void
}

export function QuotaLine({ usage, now, onMore }: QuotaLineProps) {
  if (usage.limit === null) return <p className="mt-1 text-[15px]">আপনার Download-এর কোনো সীমা নেই</p>

  const limit = usage.limit
  const remaining = Math.max(0, usage.remaining ?? limit - usage.used)
  const resetsIn = now > 0 && now < Date.parse(usage.resets_at) ? formatTimeUntilBn(usage.resets_at, now) : null
  return (
    <p className="mt-1 text-[15px]">
      {limit === 0 ? (
        'আপনার Account-এ এখন Download বন্ধ আছে'
      ) : (
        <>
          আজ {formatNumber(limit)}টির মধ্যে <span className="font-semibold tabular-nums text-white">{formatNumber(remaining)}টি</span> বাকি
          {resetsIn && <span className="text-slate-400"> · {resetsIn} পর নতুন করে শুরু</span>}
        </>
      )}
      {remaining === 0 && (
        <button type="button" onClick={onMore} aria-haspopup="dialog" className="text-link link-tap ml-2">
          Download Limit বাড়ান
        </button>
      )}
    </p>
  )
}

export default QuotaLine
