'use client'
// components/download/FormatMatrix.tsx
//
// Every quality the server found, grouped into video and audio with a
// filter: one row each, led by its number (4K, 1080p, 720p…), that downloads
// it and shows live progress inline.

import { useState, type ReactNode, type Ref } from 'react'
import { AlertCircle, Check, Download, Lock, RefreshCw, Video, X } from 'lucide-react'
import { EmptyState, Spinner } from '@/components/ui'
import type { DownloadProgressEvent, VideoFormat } from '@/lib/api'
import { IDLE, formatName, heightOf, isVideoExt, type RowState } from './types'

type Filter = 'all' | 'audio' | string

export interface FormatMatrixProps {
  formats: VideoFormat[]
  rows: Record<string, RowState>
  /** format_id of the running download, if any. */
  activeId: string | null
  onDownload: (format: VideoFormat) => void
  onCancel: () => void
  /** Open the problem report for a failed download (its message is passed along). */
  onReport?: (format: VideoFormat, message: string) => void
  /** Why no download can start right now (limit reached, offline); null when they can. */
  blockedReason: string | null
  /** When set, blocked download buttons stay pressable and call this: a way to get more. */
  onBlockedClick?: () => void
  /** What that way is called: "Recharge করুন". */
  blockedAction?: string
  /** What a download costs, beside the title. */
  price?: ReactNode
  /** Under the list: what counts and what doesn't. */
  countingNote: string
  /** Receives focus after an analysis so screen readers land on the results. */
  headingRef?: Ref<HTMLHeadingElement>
}

const BLOCKED_ID = 'downloads-blocked-reason'

function sectionTitle(ext: string): string {
  return isVideoExt(ext) ? `Video (${ext.toUpperCase()})` : `Audio (${ext.toUpperCase()})`
}

/** "12.4 MB", or null when the API couldn't tell. */
function sizeOf(format: VideoFormat): string | null {
  const size = format.filesize_human?.trim()
  return size && size.toLowerCase() !== 'unknown' ? size : null
}

const NAMED_PLATES: Record<number, { plate: string; name: string }> = {
  4320: { plate: '8K', name: 'Ultra HD' },
  2160: { plate: '4K', name: 'Ultra HD' },
  1440: { plate: '2K', name: 'Quad HD' },
}

/** The number people know a quality by: "4K", "1080p", "MP3". */
function plateOf(format: VideoFormat): string {
  const height = heightOf(format.resolution)
  if (format.type === 'audio' || !isVideoExt(format.ext) || !height) return format.ext.toUpperCase()
  // Only the exact heights: an upright 1080p reel is 1920 pixels high, and that isn't 2K.
  return NAMED_PLATES[height]?.plate ?? `${height}p`
}

/** The name beside that number, without saying it twice: "Full HD" next to 1080p, "Ultra HD" next to 4K. */
function nameBeside(format: VideoFormat): string {
  const label = formatName(format)
  if (format.type === 'audio' || !isVideoExt(format.ext)) return label
  const named = NAMED_PLATES[heightOf(format.resolution) ?? 0]
  return named?.name ?? (label.replace(/^\d+p\s+/, '') || label)
}

/** Group by container: video containers first (MP4 before WebM…), then audio. */
function groupFormats(formats: VideoFormat[]) {
  const groups: Record<string, VideoFormat[]> = {}
  for (const format of formats) {
    const key = format.ext.toLowerCase()
    if (!groups[key]) groups[key] = []
    groups[key].push(format)
  }
  const order = ['mp4', 'webm', 'mkv', 'mov', 'avi']
  const exts = Object.keys(groups).sort((a, b) => {
    const ai = order.indexOf(a)
    const bi = order.indexOf(b)
    if (ai !== -1 && bi !== -1) return ai - bi
    if (ai !== -1) return -1
    if (bi !== -1) return 1
    return a.localeCompare(b)
  })
  return { groups, exts }
}

/**
 * Guidance for people choosing on a phone data plan: the sharpest stream,
 * 720p as the balanced pick, and the smallest when there's a real choice.
 */
function qualityHints(formats: VideoFormat[]): Record<string, string> {
  const videos = formats
    .filter(f => f.type === 'video' && heightOf(f.resolution))
    .sort((a, b) => (heightOf(b.resolution) ?? 0) - (heightOf(a.resolution) ?? 0))
  const hints: Record<string, string> = {}
  if (!videos.length) return hints
  const top = videos[0]
  hints[top.format_id] = 'Best Quality'
  const hd = videos.find(f => heightOf(f.resolution) === 720)
  if (hd && hd !== top) hints[hd.format_id] = 'ফোনের জন্য উপযোগী'
  const lowest = videos[videos.length - 1]
  if (videos.length >= 3 && (heightOf(lowest.resolution) ?? 0) <= 360 && !hints[lowest.format_id]) {
    hints[lowest.format_id] = 'সবচেয়ে কম Size'
  }
  return hints
}

/** The one download to point out: 720p, else the sharpest, else the first file. */
function suggestedId(formats: VideoFormat[], hints: Record<string, string>): string | undefined {
  const videos = formats.filter(format => hints[format.format_id])
  return (videos.find(format => heightOf(format.resolution) === 720) ?? videos[0] ?? formats[0])?.format_id
}

// ── Progress ──────────────────────────────────────────────────────────────────

function ProgressDetails({
  progress,
  audio,
  onCancel,
}: {
  progress: DownloadProgressEvent
  audio: boolean
  onCancel: () => void
}) {
  const { status } = progress
  const percent = Math.max(0, Math.min(100, Math.round(progress.percent || 0)))
  const phase =
    status === 'queued'
      ? progress.position && progress.position > 1
        ? `লাইনে অপেক্ষা: আপনি ${progress.position} নম্বরে। নিজে থেকেই শুরু হবে।`
        : 'লাইনে অপেক্ষা: এরপরই আপনার পালা। নিজে থেকেই শুরু হবে।'
      : status === 'starting'
      ? 'Download প্রস্তুত হচ্ছে…'
      : status === 'merging'
      ? audio
        ? 'MP3-তে রূপান্তর হচ্ছে…'
        : 'Video এবং Audio জোড়া লাগানো হচ্ছে…'
      : null
  const showEta = progress.eta && progress.eta !== '--:--'
  const showTotal = progress.total_fmt && progress.total_fmt !== '?'

  return (
    <div className="mt-3">
      <div
        className="progress-track"
        role="progressbar"
        aria-label="Download-এর অগ্রগতি"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={phase ? undefined : percent}
        aria-valuetext={phase ?? `${percent}%`}
      >
        {phase ? (
          <div className="progress-busy" />
        ) : (
          <div className="progress-fill transition-[width] duration-500 ease-out" style={{ width: `${percent}%` }} />
        )}
      </div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <p className="flex min-w-0 flex-wrap items-center gap-x-3 text-[13px] tabular-nums text-slate-400">
          {phase ?? (
            <>
              <span className="font-semibold text-white">{percent}%</span>
              {progress.speed && <span>{progress.speed}</span>}
              {showEta && <span>{progress.eta} বাকি</span>}
              {showTotal && (
                <span className="max-sm:hidden">
                  {progress.total_fmt}-এর মধ্যে {progress.downloaded_fmt}
                </span>
              )}
            </>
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

// ── Row ───────────────────────────────────────────────────────────────────────

interface FormatRowProps {
  format: VideoFormat
  state: RowState
  /** Who this quality is for. */
  hint?: string
  /** Its button stands out; the others stay quiet. */
  suggested: boolean
  /** Another format is downloading. */
  locked: boolean
  blockedReason: string | null
  onBlockedClick?: () => void
  onDownload: (format: VideoFormat) => void
  onCancel: () => void
  onReport?: (format: VideoFormat, message: string) => void
}

function FormatRow({ format, state, hint, suggested, locked, blockedReason, onBlockedClick, onDownload, onCancel, onReport }: FormatRowProps) {
  const audio = format.type === 'audio' || !isVideoExt(format.ext)
  const size = sizeOf(format)
  const beside = nameBeside(format)
  const disabled = locked || (Boolean(blockedReason) && !onBlockedClick)
  const press = () => (blockedReason && onBlockedClick ? onBlockedClick() : onDownload(format))
  const name = `${formatName(format)}${size ? `, ${size}` : ''}`
  const retry = state.status === 'error' && state.retryable

  let action
  if (state.status === 'active') {
    action = (
      <span className="inline-flex h-10 items-center gap-2 whitespace-nowrap text-sm font-medium tabular-nums text-indigo-400">
        <Spinner size="xs" label={null} />
        {state.progress.status === 'downloading'
          ? `${Math.round(state.progress.percent || 0)}%`
          : state.progress.status === 'queued'
          ? `লাইনে ${state.progress.position ?? 1}`
          : 'কাজ চলছে'}
      </span>
    )
  } else if (state.status === 'complete') {
    action = (
      <span className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-indigo-400">
        <Check className="h-4 w-4" aria-hidden="true" />
        Save হয়েছে
      </span>
    )
  } else {
    const Icon = blockedReason ? Lock : retry ? RefreshCw : Download
    action = (
      <button
        type="button"
        onClick={press}
        disabled={disabled}
        aria-label={retry ? `আবার চেষ্টা: ${name} Download` : `${name} Download করুন`}
        aria-describedby={blockedReason ? BLOCKED_ID : undefined}
        title={locked ? 'চলমান Download শেষ হওয়া পর্যন্ত অপেক্ষা করুন' : blockedReason ?? undefined}
        className={`${suggested && !retry ? 'btn-primary' : 'btn-secondary'} btn-sm whitespace-nowrap`}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span className="max-[359px]:sr-only">{retry ? 'আবার চেষ্টা' : 'Download'}</span>
      </button>
    )
  }

  return (
    <li className={`px-4 py-3 transition-colors sm:px-5 ${state.status === 'active' ? 'bg-indigo-950' : ''}`}>
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 sm:grid sm:grid-cols-[10.5rem_minmax(0,1fr)_6rem] sm:items-baseline sm:gap-4">
          <p className="flex items-baseline gap-2">
            <span className="text-base font-semibold tabular-nums text-white">{plateOf(format)}</span>
            <span className="truncate text-sm text-slate-400">{beside}</span>
          </p>
          <p className="truncate text-sm text-slate-400 max-sm:hidden">{hint}</p>
          <p className="text-sm tabular-nums text-slate-300 sm:text-right">
            {size ?? <span className="text-slate-500">Size অজানা</span>}
            {hint && <span className="text-slate-400 sm:hidden"> · {hint}</span>}
          </p>
        </div>
        <div className="flex flex-shrink-0 justify-end sm:min-w-[7.75rem]">{action}</div>
      </div>

      {state.status === 'active' && <ProgressDetails progress={state.progress} audio={audio} onCancel={onCancel} />}
      {state.status === 'complete' && (
        <p className="mt-1.5 text-[13px] text-slate-400">Downloads Folder বা ব্রাউজারের Download তালিকায় পাবেন।</p>
      )}
      {state.status === 'error' && (
        <p className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-red-300">
          <AlertCircle className="mt-1 h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>
            {state.message}
            {onReport && (
              <>
                {' '}
                <button type="button" onClick={() => onReport(format, state.message)} className="underline underline-offset-2">
                  Report করুন
                </button>
              </>
            )}
          </span>
        </p>
      )}
    </li>
  )
}

// ── Matrix ────────────────────────────────────────────────────────────────────

export function FormatMatrix({
  formats,
  rows,
  activeId,
  onDownload,
  onCancel,
  onReport,
  blockedReason,
  onBlockedClick,
  blockedAction,
  price,
  countingNote,
  headingRef,
}: FormatMatrixProps) {
  const [filter, setFilter] = useState<Filter>('all')
  const { groups, exts } = groupFormats(formats)
  const hints = qualityHints(formats)
  const suggested = suggestedId(formats, hints)
  const videoExts = exts.filter(isVideoExt)
  const hasAudio = exts.some(ext => !isVideoExt(ext))

  const tabs: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    // "Video" while there's one video type (always MP4 today); type names only when they differ.
    ...videoExts.map(ext => ({ key: ext, label: videoExts.length === 1 ? 'Video' : ext.toUpperCase() })),
    ...(hasAudio ? [{ key: 'audio', label: 'Audio' }] : []),
  ]
  // A filter from an earlier video may not exist for this one.
  const current = tabs.some(tab => tab.key === filter) ? filter : 'all'
  const visible =
    current === 'all' ? exts : current === 'audio' ? exts.filter(ext => !isVideoExt(ext)) : exts.filter(ext => ext === current)

  return (
    <section aria-labelledby="formats-title" className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2
          id="formats-title"
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-semibold text-white outline-none sm:text-[1.375rem]"
        >
          Quality নির্বাচন করুন
        </h2>
        {price && <p className="text-[15px]">{price}</p>}
      </div>

      {tabs.length > 2 && (
        <div role="group" aria-label="দেখান" className="tabs mt-2">
          {tabs.map(tab => (
            <button key={tab.key} type="button" onClick={() => setFilter(tab.key)} aria-pressed={current === tab.key}>
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {blockedReason && (
        <div
          id={BLOCKED_ID}
          className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-line bg-band px-4 py-3 text-[15px]"
        >
          <p className="min-w-0 max-sm:w-full sm:flex-1">{blockedReason}</p>
          {onBlockedClick && blockedAction && (
            <button type="button" onClick={onBlockedClick} className="btn-primary btn-sm max-sm:w-full">
              {blockedAction}
            </button>
          )}
        </div>
      )}

      {activeId && (
        <p className="mt-4 text-sm text-slate-400">শেষ না হওয়া পর্যন্ত এই পেজ খোলা রাখুন। শেষ হলে অন্য Quality-ও Download করতে পারবেন।</p>
      )}

      {formats.length === 0 ? (
        <div className="surface-card mt-4">
          <EmptyState
            icon={Video}
            title="এখানে Download করার মতো কিছু নেই"
            description="এই Link-এ Download-যোগ্য Video বা Audio নেই। লাইভ স্ট্রিম এবং Private Video Download করা যায় না।"
          />
        </div>
      ) : (
        visible.map(ext => (
          <div key={ext} className="mt-5">
            <h3 className="mb-2 text-sm font-medium text-slate-400">{sectionTitle(ext)}</h3>
            <ul className="rows" aria-label={sectionTitle(ext)}>
              {groups[ext].map(format => (
                <FormatRow
                  key={format.format_id}
                  format={format}
                  state={rows[format.format_id] ?? IDLE}
                  hint={hints[format.format_id]}
                  suggested={format.format_id === suggested}
                  locked={activeId !== null && activeId !== format.format_id}
                  blockedReason={blockedReason}
                  onBlockedClick={onBlockedClick}
                  onDownload={onDownload}
                  onCancel={onCancel}
                  onReport={onReport}
                />
              ))}
            </ul>
          </div>
        ))
      )}

      <p className="mt-4 text-sm leading-relaxed text-slate-400">
        File-এর Size আনুমানিক। {countingNote} শুধু সেসব Video Download করুন যেগুলো রাখার অধিকার আপনার আছে।
      </p>
    </section>
  )
}

export default FormatMatrix
