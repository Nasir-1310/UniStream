'use client'
// components/download/PostSummary.tsx
//
// The Facebook post, photo or album behind the link: whose it is, when it was
// posted and what it says. Above the photos on phones, a sidebar
// from the `lg` breakpoint.

import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { PlatformBadge } from '@/components/ui'
import type { PostGallery } from '@/lib/api'
import { formatDateBn, formatNumber } from '@/lib/format'
import { MetaRow } from './VideoSummary'

export interface PostSummaryProps {
  gallery: PostGallery
  onReset: () => void
  /** True while photos are being saved (starting over would stop that). */
  resetDisabled: boolean
}

/** Longer texts start folded. */
const LONG_TEXT = 160

export function PostSummary({ gallery, onReset, resetDisabled }: PostSummaryProps) {
  const [open, setOpen] = useState(false)
  const { source, items } = gallery
  const photos = items.filter(item => item.type === 'photo').length
  const videos = items.length - photos
  const posted = source.time ? formatDateBn(source.time * 1000, { time: false }) : null
  const title = source.title || source.author || (gallery.is_album ? 'Facebook অ্যালবাম' : 'Facebook পোস্ট')
  const text = source.text.trim()
  const long = text.length > LONG_TEXT || text.split('\n').length > 4

  return (
    <aside aria-label="পোস্টের বিবরণ">
      <h2 className="line-clamp-3 break-words text-base font-semibold leading-snug text-white sm:text-[17px]">{title}</h2>
      {source.title && source.author && <p className="mt-1 truncate text-sm">{source.author}</p>}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-400">
        <PlatformBadge platform="facebook" size="md" />
        {posted && <span className="lg:hidden">{posted}</span>}
      </p>
      {text && (
        <div className="mt-3">
          <p
            className={`whitespace-pre-line break-words text-[15px] leading-relaxed ${
              long && !open ? 'line-clamp-3 lg:line-clamp-6' : 'max-h-72 overflow-y-auto'
            }`}
          >
            {text}
          </p>
          {long && (
            <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} className="text-link link-tap mt-3 text-sm">
              {open ? 'কম দেখুন' : 'পুরো লেখা দেখুন'}
            </button>
          )}
        </div>
      )}

      {/* Full details only where there is room for them. */}
      <dl className="mt-4 hidden lg:block">
        {photos > 0 && <MetaRow label="ছবি">{formatNumber(photos)}</MetaRow>}
        {videos > 0 && <MetaRow label="ভিডিও">{formatNumber(videos)}</MetaRow>}
        {posted && <MetaRow label="পোস্ট হয়েছে">{posted}</MetaRow>}
      </dl>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onReset}
          disabled={resetDisabled}
          title={resetDisabled ? 'ছবি নামানো শেষ হওয়া পর্যন্ত অপেক্ষা করুন' : undefined}
          className="btn-outline flex-1"
        >
          অন্য লিংক দিন
        </button>
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-outline flex-1"
          aria-label="Facebook-এ মূল পোস্ট দেখুন (নতুন ট্যাবে খুলবে)"
        >
          মূল পোস্ট
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </aside>
  )
}

export default PostSummary
