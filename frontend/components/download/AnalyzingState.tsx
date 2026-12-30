// components/download/AnalyzingState.tsx
//
// Progress while /video-info looks up the link. That usually takes a few
// seconds (YouTube longer), but the first request after the API has slept
// (Render free tier) can take up to a minute, so after a while the copy says
// so instead of looking stuck.
//
// The server reports no progress for a video, so the percentage is an
// estimate from the elapsed time and how long the platform usually takes:
// it climbs quickly, slows down as it nears the end, and never reaches 100%
// on its own. The photos of a Facebook post are counted as they are found
// (`photos`), so there the numbers are real. The results replace it as soon
// as they arrive.
//
// AnalysisProgressInline shows it inside the link card, right under the link.
// AnalyzingState is the outline of the coming results, for wide screens.

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import type { PhotosProgress } from '@/lib/api'
import { formatNumber } from '@/lib/format'
import type { Platform } from '@/lib/validation'

export interface AnalysisProgress {
  /** 0–95, whole numbers. */
  percent: number
  stage: string
  /** Photos are being counted: the numbers are real. */
  counting?: boolean
}

/** Typical lookup time in seconds, per platform. */
const EXPECTED_SECONDS: Record<string, number> = { youtube: 25, facebook: 6, instagram: 6 }

const STAGES: [number, string][] = [
  [0, 'সার্ভারের সাথে সংযোগ হচ্ছে…'],
  [15, 'Video-র পেজ পড়া হচ্ছে…'],
  [45, 'কোন কোন Quality আছে খোঁজা হচ্ছে…'],
  [80, 'প্রায় শেষ: File-এর Size দেখা হচ্ছে…'],
]

/** The part of the bar for opening a post, before it is known how many photos it has. */
const OPENING_PERCENT = 30

/** `percent`: the estimate so far. */
function countedProgress({ status, ready, expected }: PhotosProgress, percent: number): AnalysisProgress {
  if (expected) {
    return {
      percent: Math.floor(OPENING_PERCENT + (95 - OPENING_PERCENT) * Math.min(1, ready / expected)),
      stage: `ছবি আনা হচ্ছে: ${formatNumber(ready)}/${formatNumber(expected)}`,
      counting: true,
    }
  }
  const opening = Math.min(percent, OPENING_PERCENT)
  if (status === 'queued') return { percent: opening, stage: 'অনেক ব্যবহারকারী ছবি আনছেন, আপনার পালা আসছে…' }
  if (ready > 1) return { percent: opening, stage: `ছবি আনা হচ্ছে: ${formatNumber(ready)}টি পাওয়া গেছে`, counting: true }
  return { percent: opening, stage: 'Post-টি খোলা হচ্ছে…' }
}

function slowText({ counting }: AnalysisProgress): string {
  return counting
    ? 'অনেক ছবি থাকলে এক-দুই মিনিট লাগতে পারে। পেজটি খোলা রাখুন।'
    : 'এখনো কাজ চলছে। কিছুক্ষণ ব্যবহার না হলে সার্ভার চালু হতে এক মিনিট পর্যন্ত লাগতে পারে।'
}

/** 0 → 95%: about 80% at the expected time, then ever slower. */
function estimate(elapsedSeconds: number, expected: number): number {
  return 95 * (1 - Math.exp((-1.6 * elapsedSeconds) / expected))
}

/** The progress of a running lookup (0% while none runs). `photos`: how far a photo lookup is. */
export function useAnalysisProgress(active: boolean, platform: Platform | null, photos: PhotosProgress | null = null): AnalysisProgress {
  const expected = EXPECTED_SECONDS[platform ?? ''] ?? 15
  const [percent, setPercent] = useState(0)

  useEffect(() => {
    if (!active) return
    const started = Date.now()
    const timer = window.setInterval(() => {
      setPercent(estimate((Date.now() - started) / 1000, expected))
    }, 200)
    return () => {
      window.clearInterval(timer)
      setPercent(0)
    }
  }, [active, expected])

  const shown = active ? Math.floor(percent) : 0
  if (active && photos) return countedProgress(photos, shown)
  const stage = STAGES.reduce((label, [from, text]) => (shown >= from ? text : label), STAGES[0][1])
  return { percent: shown, stage }
}

/** Compact bar inside the link card, right under the pasted link. */
export function AnalysisProgressInline({
  progress,
  slow,
  platform = null,
  onCancel,
}: {
  progress: AnalysisProgress
  slow: boolean
  /** The link's platform: YouTube lookups take longer than Facebook/Instagram ones. */
  platform?: Platform | null
  onCancel: () => void
}) {
  return (
    <div className="mt-4" role="status" aria-live="polite">
      <div
        className="progress-track"
        role="progressbar"
        aria-label={progress.counting ? 'ছবি আনা হচ্ছে' : 'Link দেখা হচ্ছে (আনুমানিক)'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <div className="progress-fill transition-[width] duration-200" style={{ width: `${progress.percent}%` }} />
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-3">
        <p className="min-w-0 pt-1.5 text-sm leading-relaxed text-slate-400">
          <span className="font-medium text-white">
            {progress.stage} <span className="tabular-nums">{progress.percent}%</span>
          </span>
          {(slow || platform === 'youtube') && (
            <span className="block">{slow ? slowText(progress) : 'YouTube Video-তে সাধারণত 15–30 সেকেন্ড লাগে।'}</span>
          )}
        </p>
        <button type="button" onClick={onCancel} className="btn-ghost -mr-2.5 flex-shrink-0">
          <X className="h-4 w-4" aria-hidden="true" />
          বাতিল
        </button>
      </div>
    </div>
  )
}

/** Where the results will be: the video on the left, its qualities on the right. */
export function AnalyzingState() {
  return (
    <div className="grid gap-10 lg:grid-cols-[18rem_minmax(0,1fr)]" aria-hidden="true">
      <div>
        <div className="shimmer aspect-video rounded-xl" />
        <div className="shimmer mt-4 h-4 rounded" />
        <div className="shimmer mt-2.5 h-4 w-2/3 rounded" />
      </div>
      <div>
        <div className="shimmer h-6 w-48 rounded" />
        <div className="rows mt-5">
          {[0, 1, 2, 3, 4].map(row => (
            <div key={row} className="flex items-center gap-4 px-5 py-3">
              <div className="shimmer h-4 w-28 rounded" />
              <div className="shimmer ml-auto h-10 w-28 rounded-xl" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default AnalyzingState
