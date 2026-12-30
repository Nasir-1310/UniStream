'use client'
// components/download/PhotoGallery.tsx
//
// The photos of a Facebook post or album: choose some, look closer, and save
// them as separate files, one ZIP or one PDF. Every photo is chosen at first,
// so saving the whole post is one tap. A video of the same post opens in the
// normal video flow, where its quality can be chosen.

import { useState, type Ref } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Coins,
  Download,
  Info,
  Maximize2,
  Play,
  RefreshCw,
  X,
} from 'lucide-react'
import { Alert } from '@/components/ui'
import type { PostGallery, PostItem, PostVideo } from '@/lib/api'
import { creditsBn, photoCost, takaOf, type CreditRules } from '@/lib/credits'
import { countBn, formatDuration, formatNumber } from '@/lib/format'
import { FacebookPicture } from './FacebookPicture'
import { LargePhoto, PhotoPreview } from './PhotoPreview'
import { usePhotoSaving, type PhotoEntry, type SaveJob, type SaveOutcome } from './photoSaving'

export interface PhotoGalleryProps {
  gallery: PostGallery
  /** The link the photos were looked up with, and how. */
  url: string
  wholeAlbum: boolean
  /** Choose a quality for a video of this post. */
  onOpenVideo: (video: PostVideo) => void
  /** Bring the whole album this photo sits in. */
  onWholeAlbum: () => void
  /** Look the link up again: photos are missing, or their addresses have expired. */
  onReload: () => void
  /** Saving began or ended. */
  onBusyChange: (busy: boolean) => void
  onSaved: () => void
  /** Open the problem report; the message on screen goes along. */
  onReport: (message: string) => void
  /** Prices, while photos cost credits. */
  rules: CreditRules | null
  /** Paying or a refund changed the balance. */
  onBalance: (balance: number) => void
  /** Not enough credits for photos that cost this many. */
  onShort: (cost: number) => void
  /** Receives focus after a lookup so screen readers land on the results. */
  headingRef?: Ref<HTMLHeadingElement>
}

/** "16টি ছবি ও 2টি Video" */
export function countItems(items: PostItem[]): string {
  const photos = items.filter(item => item.type === 'photo').length
  const videos = items.length - photos
  return [photos ? countBn(photos, 'ছবি') : '', videos ? countBn(videos, 'Video') : ''].filter(Boolean).join(' ও ')
}

/** Why not everything is here, and whether looking again could help. */
function shortfall({ reason, missing, expected, items }: PostGallery): { text: string; again: boolean } {
  const here = countItems(items)
  switch (reason) {
    case 'limit':
      return { text: `প্রথম ${here} আনা হয়েছে${expected ? ` (মোট ${formatNumber(expected)}টি)` : ''}। একবারে এর বেশি আনা যায় না।`, again: false }
    case 'unconfirmed':
      return { text: `${here} পাওয়া গেছে। মোট কতটি আছে Facebook জানায়নি, তাই কিছু বাদ থাকতে পারে।`, again: true }
    case 'time':
      return { text: `বেশি সময় লাগায় ${here} এনে থামতে হয়েছে।`, again: true }
    case 'login':
      return {
        text: `প্রথম ${here} আনা গেছে${expected ? ` (মোট ${formatNumber(expected)}টি)` : ''}। বাকিগুলো দেখাতে Facebook Sign in চায়, তাই এখান থেকে আনা যাচ্ছে না।`,
        again: false,
      }
    case 'missing':
      return { text: `${countBn(missing, 'ছবি')} পাওয়া যায়নি। সেগুলো হয়তো সবার জন্য খোলা নয়।`, again: true }
    default:
      return { text: `Facebook মাঝপথে থামিয়ে দিয়েছে, তাই ${here} আনা গেছে। কয়েক মিনিট পর আবার চেষ্টা করুন।`, again: true }
  }
}

const OVERLAY = 'rounded bg-black/60 text-[#fff]'
const NUMBER = `absolute bottom-2 left-2 min-w-[1.375rem] px-1.5 py-1 text-center text-2xs font-medium leading-none tabular-nums ${OVERLAY}`
/** Moving through the tiles with the keyboard: not under the page header or the save bar. */
const KEEP_CLEAR = 'scroll-mb-56 scroll-mt-20'
/** A finger-sized corner of the tile; the square drawn in it (TILE_ICON) leaves the photo visible. */
const TILE_BUTTON = `group/act absolute right-0 flex h-11 w-11 items-center justify-center disabled:opacity-40 ${KEEP_CLEAR}`
const TILE_ICON = `flex h-[30px] w-[30px] items-center justify-center transition-colors group-hover/act:bg-black/85 sm:h-8 sm:w-8 ${OVERLAY}`

interface PhotoTileProps {
  entry: PhotoEntry
  picked: boolean
  busy: boolean
  onToggle: () => void
  onOpen: () => void
  onDownload: () => void
}

function PhotoTile({ entry: { photo, index }, picked, busy, onToggle, onOpen, onDownload }: PhotoTileProps) {
  const name = `ছবি ${index + 1}`
  return (
    <li className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={picked}
        aria-label={`${name} বাছাই করুন${photo.alt ? `: ${photo.alt}` : ''}`}
        className={`block aspect-square w-full overflow-hidden rounded-xl bg-slate-900 transition-shadow ${KEEP_CLEAR} ${picked ? 'ring-2 ring-indigo-400 ring-offset-2 ring-offset-page' : ''}`}
      >
        <FacebookPicture
          src={photo.thumb ?? photo.src}
          alt=""
          className={`h-full w-full object-cover transition-opacity ${picked ? '' : 'opacity-60'}`}
        />
        <span
          className={`absolute left-2 top-2 flex h-[22px] w-[22px] items-center justify-center rounded border ${
            picked ? 'border-indigo-400 bg-indigo-400 text-[#fff]' : 'border-[#fff] bg-black/35'
          }`}
          aria-hidden="true"
        >
          {picked && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
        </span>
      </button>
      <span className={`${NUMBER} pointer-events-none`} aria-hidden="true">
        {index + 1}
      </span>
      <button type="button" onClick={onOpen} aria-label={`${name} বড় করে দেখুন`} title="বড় করে দেখুন" className={`${TILE_BUTTON} top-0`}>
        <span className={TILE_ICON}>
          <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
        </span>
      </button>
      <button
        type="button"
        onClick={onDownload}
        disabled={busy}
        aria-label={`শুধু ${name} Download করুন`}
        title="শুধু এটি Download"
        className={`${TILE_BUTTON} bottom-0`}
      >
        <span className={TILE_ICON}>
          <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
        </span>
      </button>
    </li>
  )
}

function VideoTile({ video, index, busy, onOpen }: { video: PostVideo; index: number; busy: boolean; onOpen: () => void }) {
  const duration = formatDuration(video.duration)
  return (
    <li className="relative">
      <button
        type="button"
        onClick={onOpen}
        disabled={busy}
        aria-label={`Video ${index + 1}: Quality বেছে Download করুন`}
        className={`group block aspect-square w-full overflow-hidden rounded-xl bg-slate-900 disabled:opacity-60 ${KEEP_CLEAR}`}
      >
        <FacebookPicture src={video.thumb} alt="" fallback="video" className="h-full w-full object-cover" />
        <span
          className={`absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center transition-colors group-hover:bg-black/80 ${OVERLAY}`}
          aria-hidden="true"
        >
          <Play className="ml-0.5 h-5 w-5 fill-current" />
        </span>
        <span className={`absolute bottom-2 right-2 px-1.5 py-1 text-2xs font-medium leading-none ${OVERLAY}`}>
          {duration || 'Video'}
        </span>
      </button>
      <span className={`${NUMBER} pointer-events-none`} aria-hidden="true">
        {index + 1}
      </span>
    </li>
  )
}

// ── The bar at the bottom ─────────────────────────────────────────────────────

function JobProgress({ job, onCancel }: { job: SaveJob; onCancel: () => void }) {
  const { kind, done, total, packing } = job
  const text = packing
    ? `${kind.toUpperCase()} File তৈরি হচ্ছে…`
    : `${kind === 'files' ? 'ছবি Download হচ্ছে' : 'ছবি আনা হচ্ছে'}: ${formatNumber(done)}/${formatNumber(total)}`
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-[15px] font-medium tabular-nums text-white" role="status">
          {text}
        </p>
        <button type="button" onClick={onCancel} className="btn-ghost -my-1 -mr-1.5 flex-shrink-0">
          <X className="h-4 w-4" aria-hidden="true" />
          বাতিল
        </button>
      </div>
      <div
        className="progress-track mt-2"
        role="progressbar"
        aria-label="ছবি Download-এর অগ্রগতি"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={packing ? undefined : done}
      >
        {packing ? (
          <div className="progress-busy" />
        ) : (
          <div className="progress-fill transition-[width] duration-300" style={{ width: `${Math.max(3, (100 * done) / total)}%` }} />
        )}
      </div>
      {kind === 'files' && total > 1 && (
        <p className="mt-2 text-sm text-slate-400">ব্রাউজার একাধিক File Download-এর অনুমতি চাইলে “Allow”-এ ক্লিক করুন।</p>
      )}
    </div>
  )
}

const OUTCOMES: Record<SaveOutcome['tone'], { Icon: typeof Info; color: string }> = {
  success: { Icon: CheckCircle2, color: 'text-indigo-400' },
  warning: { Icon: AlertTriangle, color: 'text-amber-300' },
  danger: { Icon: AlertCircle, color: 'text-red-300' },
  info: { Icon: Info, color: 'text-slate-400' },
}

interface OutcomeNoteProps {
  outcome: SaveOutcome
  onDismiss: () => void
  onReload: () => void
  onReport: (message: string) => void
}

function OutcomeNote({ outcome, onDismiss, onReload, onReport }: OutcomeNoteProps) {
  const { Icon, color } = OUTCOMES[outcome.tone]
  const failed = outcome.tone === 'danger' || outcome.tone === 'warning'
  return (
    <div className="mb-3 flex items-start gap-2.5">
      <Icon className={`mt-1 h-4 w-4 flex-shrink-0 ${color}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed text-slate-200" role={outcome.tone === 'danger' ? 'alert' : 'status'}>
          {outcome.text}
        </p>
        {failed && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {(outcome.retry || outcome.expired) && (
              <button type="button" onClick={outcome.expired ? onReload : outcome.retry} className="btn-outline">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {outcome.expired ? 'Post-টি আবার আনুন' : 'আবার চেষ্টা করুন'}
              </button>
            )}
            <button type="button" onClick={() => onReport(outcome.text)} className="btn-ghost">
              Report করুন
            </button>
          </div>
        )}
      </div>
      <button type="button" onClick={onDismiss} aria-label="বন্ধ করুন" className="btn-icon -mr-1.5 -mt-1.5">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}

// ── Gallery ───────────────────────────────────────────────────────────────────

export function PhotoGallery({
  gallery,
  url,
  wholeAlbum,
  onOpenVideo,
  onWholeAlbum,
  onReload,
  onBusyChange,
  onSaved,
  onReport,
  rules,
  onBalance,
  onShort,
  headingRef,
}: PhotoGalleryProps) {
  const { items } = gallery
  const photos: PhotoEntry[] = []
  items.forEach((item, index) => {
    if (item.type === 'photo') photos.push({ photo: item, index })
  })
  const videos = items.length - photos.length
  const several = photos.length > 1

  const [picked, setPicked] = useState(() => new Set(photos.map(({ photo }) => photo.id)))
  /** Position in `photos` of the one shown large. */
  const [previewAt, setPreviewAt] = useState<number | null>(null)
  const saving = usePhotoSaving({ gallery, url, wholeAlbum, rules, onBusyChange, onSaved, onBalance, onShort })
  const { job, outcome, readyCount } = saving
  const busy = job !== null

  const isPicked = ({ photo }: PhotoEntry) => picked.has(photo.id)
  const chosen = photos.filter(isPicked)
  const allPicked = chosen.length === photos.length

  function toggle({ photo }: PhotoEntry) {
    setPicked(current => {
      const next = new Set(current)
      if (!next.delete(photo.id)) next.add(photo.id)
      return next
    })
  }

  const partial = gallery.complete ? null : shortfall(gallery)
  const columns = items.length > 4 ? 'grid-cols-3 sm:grid-cols-4 xl:grid-cols-5' : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'

  const cost = rules && chosen.length ? photoCost(rules, chosen.length) : 0

  return (
    <section aria-labelledby="photos-title" className="min-w-0">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="photos-title"
            ref={headingRef}
            tabIndex={-1}
            className="text-xl font-semibold text-white outline-none sm:text-[1.375rem]"
          >
            {countItems(items)}
          </h2>
          <p className="mt-0.5 text-[15px] text-slate-400" aria-live="polite">
            {several
              ? `${countBn(chosen.length, 'ছবি')} বাছাই করা আছে`
              : photos.length
              ? 'সবচেয়ে বড় Size-এ Save হবে'
              : 'একটি Video-তে চাপুন, তারপর Quality নির্বাচন করুন'}
          </p>
        </div>
        {several && (
          <button
            type="button"
            onClick={() => setPicked(new Set(allPicked ? [] : photos.map(({ photo }) => photo.id)))}
            className="btn-outline flex-shrink-0 whitespace-nowrap"
          >
            {allPicked ? 'সব বাদ দিন' : 'সব বাছাই করুন'}
          </button>
        )}
      </div>

      <div className="mb-4 space-y-2.5 empty:hidden">
        {partial && (
          <Alert
            tone="warning"
            action={
              partial.again && (
                <button type="button" onClick={onReload} disabled={busy} className="btn-outline">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  আবার আনুন
                </button>
              )
            }
          >
            {partial.text}
          </Alert>
        )}
        {gallery.has_album && (
          <Alert
            tone="info"
            action={
              <button type="button" onClick={onWholeAlbum} disabled={busy} className="btn-outline">
                পুরো Album আনুন
              </button>
            }
          >
            ছবিটি একটি Album-এর অংশ। চাইলে Album-এর সব ছবি একসাথে আনতে পারেন।
          </Alert>
        )}
        {photos.length > 0 && videos > 0 && (
          <p className="text-sm leading-relaxed text-slate-400">Video-তে চাপ দিলে Quality বেছে Download করতে পারবেন। ZIP এবং PDF শুধু ছবির জন্য।</p>
        )}
      </div>

      {items.length === 1 && photos.length === 1 ? (
        <div className="relative h-[52dvh] overflow-hidden rounded-xl bg-slate-900 sm:h-[60dvh]">
          <LargePhoto entry={photos[0]} />
        </div>
      ) : (
        <ul className={`grid gap-2.5 sm:gap-3.5 ${columns}`} aria-label={countItems(items)}>
          {items.map((item, index) => {
            if (item.type === 'video') {
              return <VideoTile key={item.id} video={item} index={index} busy={busy} onOpen={() => onOpenVideo(item)} />
            }
            const entry = { photo: item, index }
            return (
              <PhotoTile
                key={item.id}
                entry={entry}
                picked={isPicked(entry)}
                busy={busy}
                onToggle={() => toggle(entry)}
                onOpen={() => setPreviewAt(photos.findIndex(({ photo }) => photo.id === item.id))}
                onDownload={() => void saving.save('files', [entry])}
              />
            )
          })}
        </ul>
      )}

      {photos.length > 0 && (
        <div className="sticky bottom-2 z-20 mt-5 rounded-3xl border border-line bg-raised p-3 shadow-pop sm:bottom-5 sm:p-4">
          {job ? (
            <JobProgress job={job} onCancel={saving.cancel} />
          ) : readyCount > 0 ? (
            <div>
              <p className="text-sm leading-relaxed text-slate-200" role="status">
                {countBn(readyCount, 'ছবি')} তৈরি। নিচের বাটনে চেপে মেনু থেকে “Save Image” নির্বাচন করুন।
              </p>
              <div className="mt-2.5 flex gap-2">
                <button type="button" onClick={() => void saving.shareReady()} className="btn-primary btn-sm flex-1">
                  Photos-এ Save করুন ({readyCount})
                </button>
                <button type="button" onClick={saving.dismiss} className="btn-secondary btn-sm">
                  এখন না
                </button>
              </div>
            </div>
          ) : (
            <>
              {outcome && <OutcomeNote outcome={outcome} onDismiss={saving.dismiss} onReload={onReload} onReport={onReport} />}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                {rules && (
                  <p className="flex items-center gap-1.5 text-sm tabular-nums max-sm:w-full sm:mr-auto">
                    <Coins className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    {chosen.length ? (
                      <>
                        <span className="font-medium text-white">{creditsBn(cost)}</span>
                        <span className="text-slate-400">({takaOf(rules, cost)})</span>
                      </>
                    ) : (
                      <span className="text-slate-400">ছবি নির্বাচন করুন</span>
                    )}
                  </p>
                )}
                <div className={`flex gap-2 max-sm:w-full ${rules ? '' : 'sm:ml-auto'}`}>
                  <button
                    type="button"
                    onClick={() => void saving.save('files', chosen)}
                    disabled={!chosen.length}
                    aria-label={several ? `বাছাই করা ${countBn(chosen.length, 'ছবি')} Download করুন` : undefined}
                    className="btn-primary btn-sm min-w-0 max-sm:flex-1"
                  >
                    <Download className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                    <span className="truncate">{several ? `Download (${chosen.length})` : 'Download'}</span>
                  </button>
                  {several && (
                    <button
                      type="button"
                      onClick={() => void saving.save('zip', chosen)}
                      disabled={!chosen.length}
                      aria-label="বাছাই করা ছবিগুলো একটি ZIP File-এ নিন"
                      className="btn-secondary btn-sm"
                    >
                      ZIP
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void saving.save('pdf', chosen)}
                    disabled={!chosen.length}
                    aria-label="বাছাই করা ছবিগুলো একটি PDF File-এ নিন"
                    className="btn-secondary btn-sm"
                  >
                    PDF
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {photos.length > 0 && (
        <p className="mt-4 text-sm leading-relaxed text-slate-400">
          {several && '“Download” চাপলে প্রতিটি ছবি আলাদা File হিসেবে Save হয়; ZIP বা PDF-এ সব ছবি একটি File-এ। '}
          {rules
            ? `প্রতি ${rules.photo_pages}টি ছবি পর্যন্ত ${creditsBn(rules.photo_credits)}। যে ছবি আনা যায় না তার Credit ফেরত আসে। `
            : 'ছবি Download দৈনিক সীমায় গোনা হয় না। '}
          শুধু সেসব ছবি Download করুন যেগুলো রাখার অধিকার আপনার আছে।
        </p>
      )}

      <PhotoPreview
        photos={photos}
        at={previewAt}
        onMove={setPreviewAt}
        onClose={() => setPreviewAt(null)}
        isPicked={isPicked}
        onToggle={several ? toggle : undefined}
        onDownload={entry => {
          setPreviewAt(null)
          void saving.save('files', [entry])
        }}
        busy={busy}
      />
    </section>
  )
}

export default PhotoGallery
