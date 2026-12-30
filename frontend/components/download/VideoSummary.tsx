'use client'
// components/download/VideoSummary.tsx
//
// The video behind the link: thumbnail, title, channel and its details.
// Side by side on phones (so the formats stay near the top),
// a full sidebar from the `lg` breakpoint.

import { useState, type ReactNode } from 'react'
import { ArrowLeft, ExternalLink, Film } from 'lucide-react'
import { PlatformBadge } from '@/components/ui'
import type { VideoInfo } from '@/lib/api'
import { formatCompact, formatDuration } from '@/lib/format'
import { PLATFORM_LABELS, type Platform } from '@/lib/validation'

export interface VideoSummaryProps {
  info: VideoInfo
  /** Platform detected from the link. */
  platform: Platform | null
  /** The video's link (opened by "View original"). */
  url: string
  onReset: () => void
  /** Back to the photos of the post this video belongs to. */
  onBack?: () => void
  /** True while a download runs (starting over would cancel it). */
  resetDisabled: boolean
}

/** yt-dlp's upload_date is "YYYYMMDD". */
function uploadDate(value: string | undefined): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value ?? '')
  if (!match) return value || null
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return new Intl.DateTimeFormat('bn-BD-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
}

function Thumbnail({ src, title, duration }: { src: string; title: string; duration: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-900">
      {src && !failed ? (
        // Thumbnails come from many platform CDNs, so next/image's allow-list doesn't fit.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={title ? `থাম্বনেইল: ${title}` : 'Video-র থাম্বনেইল'}
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
          loading="eager"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center" aria-hidden="true">
          <Film className="h-7 w-7 text-slate-600" strokeWidth={1.5} />
        </div>
      )}
      {duration && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-2xs font-medium tabular-nums text-[#fff]">
          <span className="sr-only">দৈর্ঘ্য </span>
          {duration}
        </span>
      )}
    </div>
  )
}

export function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-line py-2 text-sm">
      <dt className="text-slate-400">{label}</dt>
      <dd className="min-w-0 truncate text-right tabular-nums text-slate-100">{children}</dd>
    </div>
  )
}

export function VideoSummary({ info, platform, url, onReset, onBack, resetDisabled }: VideoSummaryProps) {
  const duration = formatDuration(info.duration)
  const uploaded = uploadDate(info.upload_date)
  const platformName = platform ? PLATFORM_LABELS[platform] : info.platform || 'মূল সাইট'
  const title = info.title?.trim() || 'শিরোনামহীন Video'

  return (
    <aside aria-label="Video-র বিবরণ">
      <div className="flex gap-4 lg:block">
        <div className="w-32 flex-shrink-0 sm:w-48 lg:w-full">
          <Thumbnail key={info.thumbnail} src={info.thumbnail} title={title} duration={duration} />
        </div>
        <div className="min-w-0 flex-1 lg:mt-4">
          <h2 className="line-clamp-3 break-words text-base font-semibold leading-snug text-white sm:text-[17px]">{title}</h2>
          {info.uploader && <p className="mt-1 truncate text-sm">{info.uploader}</p>}
          {platform && (
            <p className="mt-1.5">
              <PlatformBadge platform={platform} size="md" />
            </p>
          )}
        </div>
      </div>

      {/* Full details only where there is room for them. */}
      <dl className="mt-4 hidden lg:block">
        {duration && <MetaRow label="দৈর্ঘ্য">{duration}</MetaRow>}
        {Boolean(info.view_count) && <MetaRow label="ভিউ">{formatCompact(info.view_count)}</MetaRow>}
        {Boolean(info.like_count) && <MetaRow label="লাইক">{formatCompact(info.like_count)}</MetaRow>}
        {uploaded && <MetaRow label="আপলোড">{uploaded}</MetaRow>}
      </dl>

      <div className="mt-4 flex flex-wrap gap-2">
        {onBack && (
          <button type="button" onClick={onBack} disabled={resetDisabled} className="btn-secondary btn-sm w-full">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Post-এর ছবিতে ফিরুন
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          disabled={resetDisabled}
          title={resetDisabled ? 'Download শেষ হওয়া পর্যন্ত অপেক্ষা করুন' : undefined}
          className="btn-outline flex-1"
        >
          অন্য Link দিন
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-outline flex-1"
          aria-label={`${platformName}-এ মূল Video দেখুন (নতুন ট্যাবে খুলবে)`}
        >
          মূল Video
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </aside>
  )
}

export default VideoSummary
