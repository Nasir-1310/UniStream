'use client'
// components/download/PhotoPreview.tsx
//
// One photo of a post, large: step through the others with the arrows, the
// arrow keys or a swipe, and save the one on screen.

import { useRef, useState, type KeyboardEvent, type TouchEvent } from 'react'
import { Check, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { Modal, Spinner } from '@/components/ui'
import { FacebookPicture } from './FacebookPicture'
import type { PhotoEntry } from './photoSaving'

export interface PhotoPreviewProps {
  photos: PhotoEntry[]
  /** Position in `photos` of the one to show; null while closed. */
  at: number | null
  onMove: (at: number) => void
  onClose: () => void
  isPicked: (entry: PhotoEntry) => boolean
  /** Choose the photo or leave it out; absent when there is nothing to choose from. */
  onToggle?: (entry: PhotoEntry) => void
  onDownload: (entry: PhotoEntry) => void
  /** Photos are being saved: another download has to wait. */
  busy: boolean
}

/** A sideways movement this long is a swipe. */
const SWIPE_PX = 48

export function PhotoPreview({ photos, at, onMove, onClose, isPicked, onToggle, onDownload, busy }: PhotoPreviewProps) {
  const entry = at === null ? null : photos[at]
  const touchRef = useRef<{ x: number; y: number } | null>(null)
  if (at === null || !entry) return null

  const several = photos.length > 1
  const step = (by: number) => several && onMove((at + by + photos.length) % photos.length)

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') step(-1)
    if (event.key === 'ArrowRight') step(1)
  }

  function onTouchStart(event: TouchEvent) {
    const touch = event.touches[0]
    touchRef.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null
  }

  function onTouchEnd(event: TouchEvent) {
    const start = touchRef.current
    const end = event.changedTouches[0]
    touchRef.current = null
    if (!start || !end) return
    const x = end.clientX - start.x
    if (Math.abs(x) > SWIPE_PX && Math.abs(x) > 2 * Math.abs(end.clientY - start.y)) step(x < 0 ? 1 : -1)
  }

  const { photo, index } = entry
  const picked = isPicked(entry)
  const arrow =
    'absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl bg-black/55 text-[#fff] transition-colors hover:bg-black/75'

  return (
    <Modal open onClose={onClose} size="video" title={`ছবি ${index + 1}`} description={several ? `${photos.length}টির মধ্যে ${at + 1} নম্বর` : undefined}>
      <div onKeyDown={onKeyDown}>
        {/* touch-pan-y: sideways swipes are ours, or the browser would go back a page. */}
        <div
          className="relative h-[58dvh] touch-pan-y touch-pinch-zoom overflow-hidden rounded-xl bg-slate-900"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <LargePhoto key={photo.id} entry={entry} />
          {several && (
            <>
              <button type="button" onClick={() => step(-1)} aria-label="আগের ছবি" className={`${arrow} left-2`}>
                <ChevronLeft className="h-6 w-6" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => step(1)} aria-label="পরের ছবি" className={`${arrow} right-2`} data-autofocus>
                <ChevronRight className="h-6 w-6" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 max-sm:[&>button]:flex-1 max-sm:[&>button]:whitespace-nowrap">
          {photo.width && photo.height && (
            <p className="mr-auto text-sm text-slate-400 tabular-nums max-sm:w-full max-sm:text-center">
              <span className="sr-only">Size </span>
              {photo.width} × {photo.height}
            </p>
          )}
          {onToggle && (
            <button type="button" onClick={() => onToggle(entry)} aria-pressed={picked} className="btn-secondary btn-sm">
              {picked && <Check className="h-4 w-4" aria-hidden="true" />}
              {picked ? 'বাছাই করা' : 'বাছাই করুন'}
            </button>
          )}
          <button type="button" onClick={() => onDownload(entry)} disabled={busy} className="btn-primary btn-sm">
            <Download className="h-4 w-4" aria-hidden="true" />
            ছবিটি Download
          </button>
        </div>
      </div>
    </Modal>
  )
}

/** Fills its box: the gallery's small picture at once, the full-size one when it arrives. */
export function LargePhoto({ entry: { photo, index } }: { entry: PhotoEntry }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  const className = 'absolute inset-0 h-full w-full object-contain'
  const alt = photo.alt || `ছবি ${index + 1}`
  return (
    <>
      {state !== 'loaded' && photo.thumb && <FacebookPicture src={photo.thumb} alt={state === 'failed' ? alt : ''} className={className} eager />}
      {(state !== 'failed' || !photo.thumb) && (
        <FacebookPicture src={photo.src} alt={alt} className={className} eager onLoad={() => setState('loaded')} onFail={() => setState('failed')} />
      )}
      {state === 'loading' && (
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 p-1.5 text-[#fff]">
          <Spinner size="sm" label="ছবি আসছে" />
        </span>
      )}
    </>
  )
}

export default PhotoPreview
