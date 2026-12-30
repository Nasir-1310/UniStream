'use client'
// components/download/LinkForm.tsx
//
// The link box: paste or type a link, see straight away whether it is a
// supported platform (its name stands out), then get the video's
// qualities or the post's photos. The same check runs again on submit, so
// unsupported sites never reach the API.

import { forwardRef, type FormEvent } from 'react'
import { ClipboardPaste, Lock, X } from 'lucide-react'
import { PlatformIcon, Spinner } from '@/components/ui'
import { PLATFORMS, PLATFORM_LABELS, UNSUPPORTED_URL_MESSAGE, validateVideoUrl } from '@/lib/validation'
import { PRIVATE_POST_TEXT, PRIVATE_VIDEO_TEXT, translateServerText } from '@/lib/serverText'
import { AnalysisProgressInline, type AnalysisProgress } from './AnalyzingState'
import { extractLink } from './types'

export interface LinkFormProps {
  value: string
  onChange: (value: string) => void
  /** Look up the current value (the page validates it again). */
  onSubmit: () => void
  /** Read the clipboard into the box. */
  onPaste: () => void
  /** Clear the box (and any result). */
  onClear: () => void
  /** Validation or API error to show under the box. */
  error: string | null
  analyzing: boolean
  /** Lookup progress, shown right under the link while `analyzing`. */
  progress?: AnalysisProgress
  /** The lookup is taking long (the server is probably waking up). */
  slow?: boolean
  /** Stop the running lookup. */
  onCancel?: () => void
  /** Why looking up a link is not possible right now (download running, offline); null when it is. */
  lockedReason: string | null
}

const INPUT_ID = 'video-url'

export const LinkForm = forwardRef<HTMLInputElement, LinkFormProps>(function LinkForm(
  { value, onChange, onSubmit, onPaste, onClear, error, analyzing, progress, slow = false, onCancel, lockedReason },
  ref,
) {
  const trimmed = value.trim()
  const check = trimmed ? validateVideoUrl(extractLink(trimmed)) : null
  const detected = check?.ok ? check.platform ?? null : null
  // Only nag about unsupported sites once the text looks like a link.
  const looksLikeLink = /^\S+\.\S{2,}/.test(trimmed)
  const unsupported = !error && Boolean(check && !check.ok && looksLikeLink)
  // A private video or post is not the user's mistake: "coming soon", not an error.
  const isPrivate = error === PRIVATE_VIDEO_TEXT || error === PRIVATE_POST_TEXT
  const locked = Boolean(lockedReason)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!analyzing && !locked) onSubmit()
  }

  const describedBy = error ? `${INPUT_ID}-error` : `${INPUT_ID}-hint`

  return (
    <form onSubmit={submit} noValidate aria-label="Link থেকে Video বা ছবি আনুন">
      <label htmlFor={INPUT_ID} className="sr-only">
        Video বা ছবির Link
      </label>

      <div className="flex flex-col gap-2 md:flex-row">
        <div className="relative min-w-0 flex-1">
          <input
            ref={ref}
            id={INPUT_ID}
            type="url"
            inputMode="url"
            enterKeyHint="go"
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder="Video বা Post-এর Link"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={analyzing}
            aria-invalid={error && !isPrivate ? true : undefined}
            aria-describedby={describedBy}
            className="input-field h-[3.25rem] pr-24 text-base"
          />
          <div className="absolute inset-y-0 right-1.5 flex items-center">
            {value ? (
              !analyzing && (
                <button type="button" onClick={onClear} className="btn-icon" aria-label="Link মুছুন" title="মুছুন">
                  <X className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              )
            ) : (
              <button type="button" onClick={onPaste} disabled={analyzing || locked} className="btn-ghost !px-2.5 !text-slate-200">
                <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
                Paste
              </button>
            )}
          </div>
        </div>
        <button
          type="submit"
          disabled={analyzing || locked || !trimmed}
          aria-describedby={lockedReason ? `${INPUT_ID}-locked` : undefined}
          className="btn-primary h-[3.25rem] whitespace-nowrap text-base md:min-w-[10rem]"
        >
          {analyzing && <Spinner size="sm" label={null} />}
          {analyzing ? 'আনা হচ্ছে…' : 'Search'}
        </button>
      </div>

      {/* Right under the link, so phones see the progress without scrolling. */}
      {analyzing && progress && onCancel && (
        <AnalysisProgressInline progress={progress} slow={slow} platform={detected} onCancel={onCancel} />
      )}

      {/* Errors are announced; hints are not. */}
      <div id={`${INPUT_ID}-error`} aria-live="polite" className="empty:hidden">
        {error && isPrivate && (
          <p className="mt-3 flex items-start gap-2.5 rounded-xl border border-line bg-band px-4 py-3 text-[15px] leading-relaxed">
            <Lock className="mt-1 h-4 w-4 flex-shrink-0 text-slate-400" aria-hidden="true" />
            <span className="min-w-0">{error}</span>
          </p>
        )}
        {error && !isPrivate && <p className="mt-2.5 text-[15px] leading-relaxed text-red-300">{error}</p>}
      </div>

      {!analyzing && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-sm">
          {!error && (
            <p id={`${INPUT_ID}-hint`} className={`leading-relaxed ${unsupported ? 'text-amber-300' : 'text-slate-400'}`}>
              {unsupported ? (
                `${translateServerText(UNSUPPORTED_URL_MESSAGE)} অন্যান্য প্ল্যাটফর্ম শীঘ্রই যুক্ত হবে।`
              ) : (
                <>
                  App-এ Share → Copy link নির্বাচন করুন, তারপর এখানে Paste করুন<span className="sm:hidden">।</span>
                </>
              )}
            </p>
          )}
          <ul className="flex items-center gap-4 sm:ml-auto" aria-label="Supported Platforms">
            {PLATFORMS.map(platform => {
              const active = detected === platform
              return (
                <li
                  key={platform}
                  className={`inline-flex items-center gap-1.5 transition-opacity ${
                    active ? 'font-medium text-white' : detected ? 'text-slate-400 opacity-50' : 'text-slate-400'
                  }`}
                >
                  <PlatformIcon platform={platform} className="h-4 w-4" />
                  {PLATFORM_LABELS[platform]}
                  {active && <span className="sr-only">(শনাক্ত হয়েছে)</span>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {lockedReason && (
        <p id={`${INPUT_ID}-locked`} className="mt-1.5 text-sm text-slate-400">
          {lockedReason}
        </p>
      )}
    </form>
  )
})

export default LinkForm
