'use client'
// frontend/app/download/page.tsx
//
// The signed-in download page: paste a YouTube / Facebook / Instagram link,
// see every quality the server can fetch, and download one with live progress.
// A Facebook post, photo or album link shows its photos instead (PhotoGallery),
// which the browser saves straight from Facebook; a video in such a post opens
// in the same quality list, with a way back to the photos.
//
// Auth is the session token (useSession), sent only as a Bearer header.
// Looking up a video goes through the /api proxy. A download takes two steps:
// POST /download/ticket runs the platform, account and credit checks and
// returns a single-use, 60-second ticket; the progress stream (SSE) then
// opens with that ticket, straight to FastAPI because the proxy can buffer it.
// EventSource cannot send headers, and the session token must never appear in
// a URL (proxy and access logs), hence the ticket. A finished download arrives
// as a short-lived file token plus the account's updated credits (or, with
// credits off, its daily usage), which reach the Navbar too through the shared
// session cache.

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { TopupDialog } from '@/components/credits/TopupDialog'
import { FeedbackDialog, type FeedbackPrefill } from '@/components/FeedbackDialog'
import { InstallBanner } from '@/components/InstallApp'
import { SharePrompt } from '@/components/ShareSite'
import { TutorialButton } from '@/components/TutorialDialog'
import { Alert, Modal, PageLoader, useToast } from '@/components/ui'
import { AnalyzingState, useAnalysisProgress } from '@/components/download/AnalyzingState'
import { FormatMatrix } from '@/components/download/FormatMatrix'
import { GettingStarted } from '@/components/download/GettingStarted'
import { LinkForm } from '@/components/download/LinkForm'
import { MoreDownloadsDialog } from '@/components/download/MoreDownloadsDialog'
import { PhotoGallery, countItems } from '@/components/download/PhotoGallery'
import { PostSummary } from '@/components/download/PostSummary'
import { QuotaLine, resetTimeText } from '@/components/download/QuotaLine'
import { VideoSummary } from '@/components/download/VideoSummary'
import { isIos, useClock, useInAppBrowser, useOnline } from '@/components/download/hooks'
import { IDLE, extractLink, formatName, heightOf, type RowState } from '@/components/download/types'
import {
  PhotosError,
  apiErrorMessage,
  apiErrorStatus,
  createDownloadTicket,
  downloadFileUrl,
  downloadProgressUrl,
  downloadResumeUrl,
  findPhotos,
  getVideoInfo,
  hasDownloadsLeft,
  isCreditError,
  isDailyLimitError,
  parseProgressEvent,
  type DownloadProgressEvent,
  type PhotosProgress,
  type PostGallery,
  type PublicUser,
  type Usage,
  type VideoFormat,
  type VideoInfo,
} from '@/lib/api'
import { clearSession, getCachedUser, getToken, refreshSession, useSession } from '@/lib/auth'
import { creditsBn, takaOf, useCreditRules } from '@/lib/credits'
import { countBn, formatNumber } from '@/lib/format'
import { warmBackend } from '@/lib/server'
import { bnError, translateServerText } from '@/lib/serverText'
import { DOWNLOAD_TUTORIAL } from '@/lib/tutorials'
import { mayHavePhotos, validateVideoUrl, type Platform } from '@/lib/validation'

/** The API's message for an expired or revoked session, as the page shows it (in Bangla). */
const SESSION_EXPIRED_TEXT = translateServerText('Your session has expired. Please sign in again.')
/** The stream's refusal of a spent or expired ticket ("This download link has expired…"). */
const TICKET_EXPIRED_RE = /download link has expired|Download Link-এর মেয়াদ শেষ/i
/** Show the "server is waking up" hint after this long. */
const SLOW_ANALYSIS_MS = 8000
/** Reconnect attempts after a dropped progress stream (the server keeps the download for 10 minutes). */
const MAX_RECONNECTS = 8
/** The server's refusal of a download it no longer has (older servers sent it with code "auth"). */
const JOB_GONE_RE = /interrupted for too long|stopped while the page was away|Download থেমে গেছে/i
const RECONNECT_DELAY_MS = 2000

const STARTING: DownloadProgressEvent = {
  status: 'starting',
  percent: 0,
  speed: '',
  eta: '--:--',
  downloaded_fmt: '0 KB',
  total_fmt: '?',
  downloaded: 0,
  total: null,
}

interface AnalysisResult {
  info: VideoInfo
  /** Normalised link the formats belong to; downloads must use this, not the box's current text. */
  url: string
  platform: Platform | null
}

/** The photos of a Facebook post or album. */
interface FoundPhotos {
  gallery: PostGallery
  /** The link they were looked up with; `wholeAlbum`: all of the album a photo link sits in. */
  url: string
  wholeAlbum: boolean
  /** Different for every lookup, so that each gallery starts fresh. */
  key: number
}

const OPENING_POST: PhotosProgress = { status: 'collecting', found: 0, ready: 0, expected: null }

/** Answers of the photo lookup that are about the account or the link itself: a video lookup would get the same. */
const REFUSALS = [400, 401, 403, 422, 429]

/**
 * When saveFile() last ran. The file comes straight from the API, a different
 * origin, where browsers ignore the `download` attribute: the click starts a
 * navigation that turns into a download, firing `beforeunload` on the way.
 * The leave-site guard lets that one through.
 */
let fileSaveStartedAt = 0
const FILE_SAVE_UNLOAD_GRACE_MS = 1500

/**
 * Hand the finished file to the browser's download manager. A hidden frame
 * fetches it, so the page never leaves: following the link instead showed
 * the API's address over the page, most visibly in the installed app,
 * where any other site opens in a browser bar. (iPhone and iPad ignore
 * downloads started inside a frame.)
 */
function saveFile(href: string): void {
  fileSaveStartedAt = Date.now()
  if (!isIos()) {
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.src = href
    document.body.appendChild(frame)
    // Long enough for the browser to take over the download, then tidy up.
    window.setTimeout(() => frame.remove(), 60_000)
    return
  }
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = ''
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

/** "2 downloads left today." / "That was today's last download." / "" for unlimited. With credits off. */
function remainingText(usage: Usage): string {
  if (usage.limit === null) return ''
  const remaining = usage.remaining ?? Math.max(0, usage.limit - usage.used)
  if (remaining <= 0) return 'এটাই ছিল আজকের শেষ Download।'
  return `আজ আরও ${countBn(remaining, 'Download')} বাকি।`
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}


// ═════════════════════════════════════════════════════════════════════════════
// Page
// ═════════════════════════════════════════════════════════════════════════════

export default function DownloadPage() {
  const { user, loading, error, refresh, signOut, setUser } = useSession({ required: true })

  let content
  if (user) {
    content = <Workspace user={user} refresh={refresh} signOut={signOut} setUser={setUser} />
  } else if (error && !loading) {
    content = (
      <div className="max-w-md">
        <Alert tone="danger" title="আপনার Account লোড করা যায়নি">
          {error}
        </Alert>
        <button type="button" onClick={() => refresh().catch(() => undefined)} className="btn-primary w-full mt-4">
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          আবার চেষ্টা করুন
        </button>
      </div>
    )
  } else {
    content = <PageLoader label="আপনার Account লোড হচ্ছে…" />
  }

  return (
    <div className="flex min-h-svh flex-col">
      <Navbar />
      <main id="main" className="container-page flex-1 py-7 sm:py-12">
        {content}
      </main>
      <Footer />
    </div>
  )
}

// ═════════════════════════════════════════════════════════════════════════════
// Workspace (signed in)
// ═════════════════════════════════════════════════════════════════════════════

interface WorkspaceProps {
  user: PublicUser
  refresh: () => Promise<PublicUser | null>
  signOut: () => void
  setUser: (user: PublicUser) => void
}

function Workspace({ user, refresh, signOut, setUser }: WorkspaceProps) {
  const toast = useToast()
  const now = useClock()
  const online = useOnline()
  const inAppBrowser = useInAppBrowser()
  const rules = useCreditRules()

  const [url, setUrl] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  /** Platform of the link being looked up (YouTube takes longer: sets the progress estimate). */
  const [analyzingPlatform, setAnalyzingPlatform] = useState<Platform | null>(null)
  const [slow, setSlow] = useState(false)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  /** A post's photos. They stay behind `result` while one of the post's videos is open. */
  const [photos, setPhotos] = useState<FoundPhotos | null>(null)
  /** How far the running photo lookup is; null for a video, whose progress is an estimate. */
  const [photosProgress, setPhotosProgress] = useState<PhotosProgress | null>(null)
  const [savingPhotos, setSavingPhotos] = useState(false)
  const [rows, setRows] = useState<Record<string, RowState>>({})
  const [activeId, setActiveId] = useState<string | null>(null)
  /** True once the server is actually downloading (the stream is open), not while the ticket is fetched. */
  const [streaming, setStreaming] = useState(false)
  const [limitNotice, setLimitNotice] = useState<string | null>(null)
  // Daily limit reached: the "contact us for more (subscription)" popup.
  const [moreOpen, setMoreOpen] = useState(false)
  /** Open top-up dialog, with what the download it is for costs. */
  const [topup, setTopup] = useState<{ cost: number | null } | null>(null)
  // A download finished on this page: time to suggest sharing the site.
  const [savedOne, setSavedOne] = useState(false)
  const [authIssue, setAuthIssue] = useState<string | null>(null)
  const [hideTempNotice, setHideTempNotice] = useState(false)
  const [hideInAppNotice, setHideInAppNotice] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const progress = useAnalysisProgress(analyzing, analyzingPlatform, photosProgress)
  /** Open "Report a problem / feedback" dialog, with what it should start from. */
  const [feedback, setFeedback] = useState<FeedbackPrefill | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const photosHeadingRef = useRef<HTMLHeadingElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  const analysisRef = useRef<AbortController | null>(null)
  /** The pending POST /download/ticket, so Cancel (or leaving) can abort it. */
  const ticketRef = useRef<AbortController | null>(null)
  const streamRef = useRef<EventSource | null>(null)
  /** format_id of the running download; a ref so stream callbacks see the latest value. */
  const activeRef = useRef<string | null>(null)
  /** Focus the link box once analysis ends (it is disabled while it runs). */
  const focusInputWhenIdle = useRef(false)
  const refreshedForReset = useRef<string | null>(null)

  const usage = user.usage
  /** null when credits are off; the daily limit counts then. */
  const credits = user.credits ?? null
  /** The open video's price. */
  const price = credits ? result?.info.credits ?? null : null

  // ── Lifecycle ───────────────────────────────────────────────────────────────

  // Start waking the API (Render free tier) while the user finds a link.
  useEffect(() => {
    warmBackend()
  }, [])

  // Leaving the page ends the lookup, the ticket request and the stream; the
  // server then drops the unfinished download without counting it.
  useEffect(() => {
    return () => {
      analysisRef.current?.abort()
      ticketRef.current?.abort()
      streamRef.current?.close()
    }
  }, [])

  // Closing or reloading the tab mid-download cancels it, so ask first. Not
  // while the ticket is being fetched: nothing is lost then, and a 401 there
  // redirects to sign-in, which must not trigger a "Leave site?" prompt.
  useEffect(() => {
    if (!streaming) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // A finished file being saved, not the user leaving (see saveFile).
      if (Date.now() - fileSaveStartedAt < FILE_SAVE_UNLOAD_GRACE_MS) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [streaming])

  // Coming back to the tab (perhaps after downloading on another device):
  // re-read the usage. refreshSession() is deduplicated and rate-limited.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshSession().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  // Past the daily reset the cached numbers are yesterday's: fetch today's once.
  const resetPassed = now > 0 && now >= Date.parse(usage.resets_at)
  useEffect(() => {
    if (!resetPassed || refreshedForReset.current === usage.resets_at) return
    refreshedForReset.current = usage.resets_at
    refresh().catch(() => undefined)
  }, [resetPassed, usage.resets_at, refresh])

  useEffect(() => {
    if (analyzing || !focusInputWhenIdle.current) return
    focusInputWhenIdle.current = false
    inputRef.current?.focus()
  }, [analyzing])

  // New results, or a post's photos again after one of its videos: put
  // screen-reader focus on them, and scroll them into view when they start
  // below the fold (phones).
  const shown = analyzing ? null : result ?? photos
  useEffect(() => {
    if (!shown) return
    const photosHeading = headingRef.current ? null : photosHeadingRef.current
    ;(headingRef.current ?? photosHeading)?.focus({ preventScroll: true })
    const box = resultsRef.current
    // On phones the post's text comes first, so the photos can start much lower than the box.
    if (box && (photosHeading ?? box).getBoundingClientRect().top > window.innerHeight * 0.55) {
      box.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
    }
  }, [shown])

  // ── Analysis ────────────────────────────────────────────────────────────────

  async function analyze(raw: string = url) {
    if (activeRef.current || savingPhotos) return
    const check = validateVideoUrl(extractLink(raw))
    if (!check.ok) {
      setUrlError(bnError(check.error))
      inputRef.current?.focus()
      return
    }
    if (!online) {
      setUrlError('আপনি Offline-এ আছেন। ইন্টারনেটে যুক্ত হয়ে আবার চেষ্টা করুন।')
      return
    }

    setUrl(check.value)
    setPhotos(null)
    await lookUp(check.value, check.platform ?? null)
  }

  /**
   * Show what a link holds: a video's qualities, or the photos of a Facebook
   * post. `wholeAlbum` brings the album around a photo. `fromGallery`: asked
   * for from the photos on screen, which come back when nothing is found.
   */
  async function lookUp(link: string, platform: Platform | null, options: { wholeAlbum?: boolean; fromGallery?: boolean } = {}) {
    const { wholeAlbum = false, fromGallery = false } = options
    analysisRef.current?.abort()
    const controller = new AbortController()
    analysisRef.current = controller
    const { signal } = controller
    setUrlError(null)
    setLimitNotice(null)
    setResult(null)
    setRows({})
    setSlow(false)
    setPhotosProgress(null)
    setAnalyzingPlatform(platform)
    setAnalyzing(true)
    // On phones the progress is in the link card, far above the photos.
    if (fromGallery) window.scrollTo({ top: 0 })
    const slowTimer = window.setTimeout(() => setSlow(true), SLOW_ANALYSIS_MS)

    try {
      let videoUrl = link
      let photosError: unknown = null
      if (mayHavePhotos(link)) {
        setPhotosProgress(OPENING_POST)
        try {
          const found = await findPhotos(link, { wholeAlbum, signal, onProgress: setPhotosProgress })
          if (analysisRef.current !== controller) return
          if (found.kind === 'gallery') {
            setPhotos({ gallery: found, url: link, wholeAlbum, key: Date.now() })
            setAnnouncement(`${countItems(found.items)} পাওয়া গেছে।`)
            return
          }
          videoUrl = found.url
        } catch (err) {
          if (signal.aborted || REFUSALS.includes(apiErrorStatus(err) ?? 0)) throw err
          // No photos to show, or this lookup is out of order: there may still be a video.
          photosError = err
        }
        setPhotosProgress(null)
      }

      const info = await getVideoInfo(videoUrl, { signal }).catch(err => {
        // What the photo lookup saw says more about a post than "no video".
        throw photosError instanceof PhotosError && !signal.aborted ? photosError : err
      })
      if (analysisRef.current !== controller) return
      setResult({ info, url: videoUrl, platform })
      setAnnouncement(
        info.formats.length
          ? `${info.title || 'এই Video'}-এর জন্য ${countBn(info.formats.length, 'Download অপশন')} পাওয়া গেছে।`
          : 'এই Link-এ Download করার মতো কিছু নেই।',
      )
    } catch (err) {
      if (signal.aborted || analysisRef.current !== controller) return
      const message = apiErrorMessage(err, 'এই Link থেকে কিছু আনা যায়নি। Link-টি দেখে আবার চেষ্টা করুন।')
      if (fromGallery) {
        toast.error('আনা যায়নি', { description: message })
      } else {
        setUrlError(message)
        focusInputWhenIdle.current = true
      }
    } finally {
      window.clearTimeout(slowTimer)
      if (analysisRef.current === controller) {
        analysisRef.current = null
        setAnalyzing(false)
        setPhotosProgress(null)
        setSlow(false)
      }
    }
  }

  function cancelAnalysis() {
    analysisRef.current?.abort()
    analysisRef.current = null
    setAnalyzing(false)
    setPhotosProgress(null)
    setSlow(false)
    focusInputWhenIdle.current = !photos // else the photos come back
    setAnnouncement('খোঁজা বন্ধ করা হয়েছে।')
  }

  async function pasteFromClipboard() {
    let text = ''
    try {
      if (!navigator.clipboard?.readText) throw new Error('Clipboard unavailable')
      text = (await navigator.clipboard.readText()).trim()
    } catch {
      toast.info('Clipboard খোলা যায়নি', { description: 'Link-এর বক্সে চেপে ধরে Paste নির্বাচন করুন।' })
      inputRef.current?.focus()
      return
    }
    if (!text) {
      toast.info('Clipboard খালি', { description: 'আগে একটি Video বা ছবির Link Copy করুন, তারপর Paste-এ ক্লিক করুন।' })
      return
    }
    const link = extractLink(text)
    setUrl(link)
    // A supported link starts straight away; anything else stays in the box with the reason.
    const check = validateVideoUrl(link)
    if (check.ok) void analyze(link)
    else setUrlError(bnError(check.error))
  }

  function clearLink() {
    setUrl('')
    setUrlError(null)
    inputRef.current?.focus()
  }

  function startOver() {
    if (activeRef.current || savingPhotos) return
    analysisRef.current?.abort()
    analysisRef.current = null
    setResult(null)
    setPhotos(null)
    setRows({})
    setUrl('')
    setUrlError(null)
    setLimitNotice(null)
    inputRef.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  /** From one of a post's videos back to its photos. */
  function backToPhotos() {
    if (activeRef.current) return
    setResult(null)
    setRows({})
  }

  // ── Downloads ───────────────────────────────────────────────────────────────

  function setRow(formatId: string, state: RowState) {
    setRows(prev => ({ ...prev, [formatId]: state }))
  }

  /** Stop the ticket request or the stream, and unlock the other formats. */
  function endStream() {
    ticketRef.current?.abort()
    ticketRef.current = null
    streamRef.current?.close()
    streamRef.current = null
    activeRef.current = null
    setActiveId(null)
    setStreaming(false)
  }

  /**
   * Start a download in two steps: ask for a ticket (the server checks the
   * link, the account and its credits, and answers with a normal HTTP
   * error the page can show), then open the progress stream with it.
   * `isRetry` marks the single automatic retry after the stream turned down
   * its ticket.
   */
  async function startDownload(format: VideoFormat, isRetry = false) {
    const analysed = result
    if (!analysed || activeRef.current) return
    const formatId = format.format_id
    if (!online) {
      toast.error('আপনি Offline-এ আছেন', { description: 'ইন্টারনেটে যুক্ত হয়ে আবার চেষ্টা করুন।' })
      return
    }
    // The cache can be fresher than this render (another tab finished a download).
    if (!credits && !hasDownloadsLeft(getCachedUser()?.usage ?? usage)) return
    if (!getToken()) return // signed out elsewhere; useSession is redirecting

    // Lock the list straight away: on a sleeping server the ticket can take a while.
    const controller = new AbortController()
    ticketRef.current = controller
    activeRef.current = formatId
    setActiveId(formatId)
    setLimitNotice(null)
    setRow(formatId, { status: 'active', progress: STARTING })
    if (!isRetry) setAnnouncement(`Download শুরু হচ্ছে: ${formatName(format)}।`)

    let ticket: string
    try {
      const issued = await createDownloadTicket(
        {
          url: analysed.url,
          format_id: formatId,
          ext: format.ext,
          height: format.type === 'video' ? heightOf(format.resolution) : null,
          source: analysed.info.source,
        },
        { signal: controller.signal },
      )
      ticket = issued.ticket
    } catch (err) {
      // Cancelled, or the page closed: endStream() has already reset the row.
      if (controller.signal.aborted) return
      endStream()
      refuseDownload(format, err)
      return
    }
    if (controller.signal.aborted) return
    ticketRef.current = null

    // Single use and valid for 60 seconds, so it is opened right away and
    // every retry asks for a new one.
    let settled = false
    let received = false
    let lastStatus = STARTING.status
    // From the first event: lets the page reconnect to the same download if
    // the stream drops (the server keeps it running for 60 seconds).
    let jobId: string | null = null
    let resumeCode: string | null = null
    let reconnects = 0

    const open = (streamUrl: string): boolean => {
      let stream: EventSource
      try {
        stream = new EventSource(streamUrl)
      } catch {
        return false
      }
      streamRef.current = stream
      setStreaming(true)

      stream.onmessage = message => {
        if (settled || streamRef.current !== stream) return
        const event = parseProgressEvent(message.data)
        if (!event) return
        received = true
        reconnects = 0
        if (event.job_id && event.resume) {
          jobId = event.job_id
          resumeCode = event.resume
        }

        if (event.status === 'complete') {
          settled = true
          endStream()
          finishDownload(format, event)
          return
        }
        if (event.status === 'error') {
          settled = true
          endStream()
          failDownload(format, event, isRetry)
          return
        }
        if (event.status !== lastStatus) {
          lastStatus = event.status
          if (event.status === 'merging') {
            setAnnouncement(format.type === 'audio' ? 'MP3-তে রূপান্তর হচ্ছে।' : 'প্রায় শেষ: File প্রস্তুত হচ্ছে।')
          } else if (event.status === 'queued') {
            setAnnouncement('অনেক ব্যবহারকারী Download করছেন। আপনার Download লাইনে আছে, নিজে থেকেই শুরু হবে।')
          }
        }
        setRow(formatId, { status: 'active', progress: event })
      }

      // EventSource would reconnect on its own and replay the spent ticket,
      // so errors are handled here: reconnect to the same download with its
      // resume code a few times, and only then give up.
      stream.onerror = () => {
        if (settled || streamRef.current !== stream) return
        stream.close()
        if (jobId && resumeCode && document.visibilityState === 'hidden') {
          // A phone pauses pages in the background, which drops the stream.
          // The download keeps running on the server; reconnect when the user
          // comes back instead of spending the retries while the page sleeps.
          const resumeUrl = downloadResumeUrl(jobId, resumeCode)
          setAnnouncement('সার্ভারে Download চলছে। পেজে ফিরলে অগ্রগতি আবার দেখাবে।')
          const onVisible = () => {
            if (document.visibilityState !== 'visible') return
            document.removeEventListener('visibilitychange', onVisible)
            if (settled || streamRef.current !== stream) return
            if (!open(resumeUrl)) giveUp()
          }
          document.addEventListener('visibilitychange', onVisible)
          return
        }
        if (jobId && resumeCode && reconnects < MAX_RECONNECTS) {
          reconnects += 1
          const resumeUrl = downloadResumeUrl(jobId, resumeCode)
          setAnnouncement('সংযোগ বিচ্ছিন্ন। আবার যুক্ত হচ্ছে…')
          window.setTimeout(() => {
            // Cancelled, or another stream took over, while waiting.
            if (settled || streamRef.current !== stream) return
            if (!open(resumeUrl)) giveUp()
          }, RECONNECT_DELAY_MS * reconnects)
          return
        }
        giveUp()
      }
      return true
    }

    const giveUp = () => {
      if (settled) return
      settled = true
      endStream()
      const message =
        navigator.onLine === false
          ? 'আপনি Offline হয়ে যাওয়ায় Download থেমে গেছে। ইন্টারনেটে যুক্ত হয়ে আবার চেষ্টা করুন।'
          : received
          ? 'Download শেষ হওয়ার আগেই সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন। অসম্পূর্ণ Download-এর জন্য কোনো চার্জ করা হয়নি।'
          : 'Download সার্ভারে পৌঁছানো যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।'
      setRow(formatId, { status: 'error', message, retryable: true })
      setAnnouncement(`Download ব্যর্থ হয়েছে। ${message}`)
    }

    if (!open(downloadProgressUrl(ticket))) {
      endStream()
      setRow(formatId, { status: 'error', message: 'Download শুরু করা যায়নি। আবার চেষ্টা করুন।', retryable: true })
    }
  }

  /** The ticket request was refused (or failed): say why, next to the quality that was chosen. */
  function refuseDownload(format: VideoFormat, err: unknown) {
    const formatId = format.format_id
    const status = apiErrorStatus(err)
    const message = apiErrorMessage(err, 'Download শুরু করা যায়নি। আবার চেষ্টা করুন।')
    if (status === 401) {
      // lib/api has already ended the session and is taking the user to sign in.
      setRow(formatId, { status: 'error', message, retryable: false })
    } else if (status === 403) {
      // Blocked, or moved back to pending, since the page loaded.
      setAuthIssue(message)
      setRow(formatId, { status: 'error', message, retryable: false })
    } else if (isCreditError(err)) {
      // Spent since the page loaded (another tab), or held by a running download.
      setTopup({ cost: price })
      setRow(formatId, { status: 'error', message, retryable: true })
      refresh().catch(() => undefined)
    } else if (isDailyLimitError(err)) {
      // Today's downloads are used up (or taken by downloads in progress), or
      // downloads are turned off for the account: the quota banner, not Retry.
      setLimitNotice(message)
      setMoreOpen(true)
      setRow(formatId, { status: 'error', message, retryable: false })
      // The server counted downloads this page doesn't know about (another tab or device).
      refresh().catch(() => undefined)
    } else {
      // 400/422: this link or quality can't be downloaded. 409: two downloads
      // already running. 429: too many attempts this hour. Network errors and
      // 5xx: worth another try.
      setRow(formatId, { status: 'error', message, retryable: status !== 400 && status !== 422 })
    }
    setAnnouncement(`Download শুরু হয়নি। ${message}`)
  }

  function finishDownload(format: VideoFormat, event: DownloadProgressEvent) {
    const formatId = format.format_id
    if (!event.token) {
      setRow(formatId, { status: 'error', message: 'File প্রস্তুত হয়নি। আবার চেষ্টা করুন।', retryable: true })
      return
    }
    saveFile(downloadFileUrl(event.token))
    setRow(formatId, { status: 'complete' })
    setSavedOne(true)

    // Read the cache, not this render's `user`: it may have been refreshed meanwhile.
    const latest = getCachedUser()
    const paid = event.credits
    if (latest && (event.usage || paid)) {
      setUser({
        ...latest,
        usage: event.usage ?? latest.usage,
        credits:
          latest.credits && paid && paid.balance !== null
            ? { balance: paid.balance, used: latest.credits.used + paid.charged }
            : latest.credits,
      })
    }
    const left = paid
      ? `${creditsBn(paid.charged)} চার্জ করা হয়েছে${paid.balance === null ? '' : `, বর্তমান Balance ${formatNumber(paid.balance)}`}।`
      : event.usage
      ? remainingText(event.usage)
      : ''
    // iPhone saves downloads to the Files app, not Photos: say where to look.
    const saved = isIos()
      ? 'Safari এখন File-টি Download করছে (বড় File-এ কয়েক মিনিট লাগে)। অ্যাড্রেস বারের ↓ আইকনে অগ্রগতি দেখুন। শেষ হলে Files App → Downloads-এ পাবেন; Photos-এ রাখতে File-টি খুলে Share → Save Video চাপুন।'
      : 'আপনার ডিভাইসে Save হয়েছে।'
    toast.success('Download সম্পূর্ণ', {
      description: `${saved}${left ? ` ${left}` : ''}`,
      duration: isIos() ? 15_000 : undefined,
    })
    setAnnouncement(`Download সম্পূর্ণ: ${formatName(format)}। ${left}`)
  }

  function failDownload(format: VideoFormat, event: DownloadProgressEvent, isRetry: boolean) {
    const formatId = format.format_id
    // The stream's messages come from the API in English: shown in Bangla.
    const message = translateServerText(event.error?.trim()) || 'Download ব্যর্থ হয়েছে। আবার চেষ্টা করুন।'
    if (event.code === 'gone' || (event.code === 'auth' && JOB_GONE_RE.test(`${event.error ?? ''} ${message}`))) {
      // The server no longer has this download (left too long, or it
      // restarted). Nothing is wrong with the account: offer Retry, never
      // sign-out, and don't silently start a long download over again.
      setRow(formatId, {
        status: 'error',
        message: 'Download শেষ হওয়ার আগেই থেমে গেছে (পেজটি দীর্ঘক্ষণ বন্ধ ছিল, বা সার্ভার রিস্টার্ট হয়েছে)। এর জন্য কোনো চার্জ করা হয়নি। আবার চেষ্টা করুন।',
        retryable: true,
      })
      setAnnouncement('Download ব্যর্থ হয়েছে। আবার চেষ্টা করুন।')
      return
    }
    switch (event.code) {
      case 'auth':
        if (!isRetry) {
          // Usually the ticket ran out before the stream opened (a slow
          // connection). A fresh ticket fixes that; if the session or the
          // account is the real problem, the ticket request says so instead.
          void startDownload(format, true)
          return
        }
        if (TICKET_EXPIRED_RE.test(message)) {
          setRow(formatId, { status: 'error', message, retryable: true })
        } else {
          // Expired session, password changed elsewhere, or the account was blocked.
          setAuthIssue(message)
          setRow(formatId, { status: 'error', message, retryable: false })
        }
        break
      case 'credits':
        setTopup({ cost: price })
        setRow(formatId, { status: 'error', message, retryable: true })
        refresh().catch(() => undefined)
        break
      case 'limit':
        setLimitNotice(message)
        setMoreOpen(true)
        setRow(formatId, { status: 'error', message, retryable: false })
        // The server counted something this page doesn't know about yet.
        refresh().catch(() => undefined)
        break
      case 'platform':
        setRow(formatId, { status: 'error', message, retryable: false })
        break
      default:
        // 'busy' (two downloads already running, or the server is full) and
        // ordinary failures: worth another try.
        setRow(formatId, { status: 'error', message, retryable: true })
    }
    setAnnouncement(`Download ব্যর্থ হয়েছে। ${message}`)
  }

  function cancelDownload() {
    const formatId = activeRef.current
    if (!formatId) return
    endStream()
    setRow(formatId, IDLE)
    toast.info('Download বাতিল হয়েছে', { description: credits ? 'কোনো Credit চার্জ করা হয়নি।' : 'এটি আজকের সীমায় গোনা হয়নি।' })
    setAnnouncement('Download বাতিল হয়েছে।')
  }

  /** "Report this problem" on a failed download: the link, quality and error go along. */
  function reportProblem(format: VideoFormat, message: string) {
    const analysed = result
    setFeedback({
      kind: 'problem',
      url: analysed?.url,
      details: [
        `Quality: ${formatName(format)}`,
        analysed?.platform ? `Platform: ${analysed.platform}` : null,
        analysed?.info.title ? `Video: ${analysed.info.title}` : null,
        `Error: ${message}`,
      ]
        .filter(Boolean)
        .join(' · '),
    })
  }

  function reportPhotosProblem(message: string) {
    if (!photos) return
    const { gallery, url: link, wholeAlbum } = photos
    setFeedback({
      kind: 'problem',
      url: link,
      details: `Photos: ${gallery.items.length}${wholeAlbum ? ' (whole album)' : ''} · Platform: facebook · Error: ${message}`,
    })
  }

  /** Paying for photos, or a refund, changed the balance. */
  function onBalance(balance: number) {
    const latest = getCachedUser()
    if (!latest?.credits) return
    const { balance: before, used } = latest.credits
    setUser({ ...latest, credits: { balance, used: Math.max(0, used + before - balance) } })
  }

  function goToSignIn() {
    const expired = authIssue === SESSION_EXPIRED_TEXT
    setAuthIssue(null)
    if (expired) {
      // useSession({ required: true }) sends us to /?session=expired.
      clearSession({ expired: true })
    } else {
      signOut()
    }
  }

  // ── Derived state ───────────────────────────────────────────────────────────

  const exhausted = !credits && !hasDownloadsLeft(usage)
  const short = credits !== null && price !== null && price > credits.balance
  const blockedReason = !online
    ? 'আপনি Offline-এ আছেন। Download করতে ইন্টারনেটে যুক্ত হন।'
    : short
    ? `এই Video-র জন্য আরও ${creditsBn(price - credits.balance)} প্রয়োজন। বর্তমান Balance ${formatNumber(credits.balance)}।`
    : exhausted
    ? usage.limit === 0
      ? 'আপনার Account-এ Download বন্ধ আছে। ভুল মনে হলে আমাদের সাথে যোগাযোগ করুন।'
      : `আজকের সব Download ব্যবহার হয়ে গেছে। আবার চালু হবে ${resetTimeText(usage)}-এ।`
    : null
  const lockedReason = activeId
    ? 'একটি Download চলছে। আরেকটি Link আনার আগে এটি শেষ হওয়া পর্যন্ত অপেক্ষা করুন, অথবা বাতিল করুন।'
    : savingPhotos
    ? 'ছবি Download হচ্ছে। আরেকটি Link আনার আগে শেষ হওয়া পর্যন্ত অপেক্ষা করুন, অথবা বাতিল করুন।'
    : !online
    ? 'আপনি Offline-এ আছেন। Video বা ছবি আনতে ইন্টারনেটে যুক্ত হন।'
    : null
  const sessionExpired = authIssue === SESSION_EXPIRED_TEXT

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <header>
          <h1 className="text-[1.625rem] font-semibold text-white sm:text-3xl">Video ও Photo Download</h1>
          {credits ? (
            <p className="mt-1 text-[15px]">
              Balance: <span className="font-semibold tabular-nums text-white">{creditsBn(credits.balance)}</span>
              <button type="button" onClick={() => setTopup({ cost: null })} aria-haspopup="dialog" className="text-link link-tap ml-2">
                Recharge
              </button>
            </p>
          ) : (
            <QuotaLine usage={usage} now={now} onMore={() => setMoreOpen(true)} />
          )}
        </header>
        <div className="flex gap-1 max-sm:order-last max-sm:-ml-3.5 max-sm:mt-2 sm:-mr-3.5">
          <TutorialButton
            tutorial={DOWNLOAD_TUTORIAL}
            label={DOWNLOAD_TUTORIAL.video ? 'Video Guide' : 'How it works'}
            className="btn-ghost whitespace-nowrap"
          />
          <button
            type="button"
            onClick={() => setFeedback({ kind: 'feedback' })}
            aria-haspopup="dialog"
            aria-expanded={feedback !== null}
            className="btn-ghost whitespace-nowrap"
          >
            Report / Feedback
          </button>
        </div>

        <div className="mt-5 space-y-3 empty:hidden sm:col-span-2">
          {!online && (
            <Alert tone="warning" title="আপনি Offline-এ আছেন">
              Video বা ছবি আনতে ও Download করতে ইন্টারনেটে যুক্ত হন।
            </Alert>
          )}
          {user.temp_password && !hideTempNotice && (
            <Alert
              tone="info"
              title="নিজের Password সেট করুন"
              onDismiss={() => setHideTempNotice(true)}
              action={
                <Link href="/account#password" className="btn-outline">
                  Password পরিবর্তন করুন
                </Link>
              }
            >
              আপনি একটি অস্থায়ী Password ব্যবহার করছেন। নিরাপত্তার জন্য এখনই নিজের Password সেট করুন।
            </Alert>
          )}
          {inAppBrowser && !hideInAppNotice && (
            <Alert tone="info" title="পেজটি Chrome বা Safari-তে খুলুন" onDismiss={() => setHideInAppNotice(true)}>
              Facebook, Messenger এবং Instagram-এর ভেতরের ব্রাউজার প্রায়ই File Download আটকে দেয়। ⋮ বা ··· মেনু থেকে
              “Open in browser” নির্বাচন করুন।
            </Alert>
          )}
          {limitNotice && (
            <Alert tone="warning" title="Download শুরু হয়নি" onDismiss={() => setLimitNotice(null)}>
              {limitNotice}
            </Alert>
          )}
        </div>

        <div className="mt-5 sm:col-span-2">
          <LinkForm
            ref={inputRef}
            value={url}
            onChange={value => {
              setUrl(value)
              if (urlError) setUrlError(null)
            }}
            onSubmit={() => void analyze()}
            onPaste={() => void pasteFromClipboard()}
            onClear={clearLink}
            error={urlError}
            analyzing={analyzing}
            progress={progress}
            slow={slow}
            onCancel={cancelAnalysis}
            lockedReason={lockedReason}
          />
        </div>
      </div>

      <div ref={resultsRef} className="mt-8 scroll-mt-20 sm:mt-12">
        {savedOne && (
          <div className="mb-6 empty:hidden">
            <SharePrompt show={savedOne} />
          </div>
        )}
        {analyzing ? (
          // The progress itself is inside the link card (LinkForm).
          <div className="hidden lg:block">
            <AnalyzingState />
          </div>
        ) : result ? (
          <>
            {result.info.notice && (
              <Alert tone="warning" className="mb-4">
                {translateServerText(result.info.notice)}
              </Alert>
            )}
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-12">
              <div className="lg:sticky lg:top-24">
                <VideoSummary
                  info={result.info}
                  platform={result.platform}
                  url={result.url}
                  onReset={startOver}
                  onBack={photos ? backToPhotos : undefined}
                  resetDisabled={Boolean(activeId)}
                />
              </div>
              <FormatMatrix
                key={result.url}
                formats={result.info.formats ?? []}
                rows={rows}
                activeId={activeId}
                onDownload={format => void startDownload(format)}
                onCancel={cancelDownload}
                onReport={reportProblem}
                blockedReason={blockedReason}
                onBlockedClick={
                  !online ? undefined : short ? () => setTopup({ cost: price }) : exhausted ? () => setMoreOpen(true) : undefined
                }
                blockedAction={short ? 'Recharge করুন' : 'Download Limit বাড়ান'}
                price={
                  credits &&
                  price !== null && (
                    <>
                      <span className="font-semibold tabular-nums text-white">{creditsBn(price)}</span>{' '}
                      <span className="text-slate-400">({takaOf(rules, price)}), সব Quality-তে একই মূল্য</span>
                    </>
                  )
                }
                countingNote={
                  credits
                    ? 'Download শেষ হলে তবেই Credit চার্জ করা হয়; বাতিল বা অসম্পূর্ণ হলে নয়।'
                    : 'শুধু সম্পূর্ণ Download দৈনিক সীমায় গোনা হয়।'
                }
                headingRef={headingRef}
              />
            </div>
          </>
        ) : photos ? null : (
          <div className="space-y-8 sm:space-y-12">
            <InstallBanner />
            <GettingStarted />
          </div>
        )}
        {/* Only hidden while one of its videos is open or the album is on its way, so the chosen photos stay chosen. */}
        {photos && (
          <div hidden={analyzing || result !== null}>
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-12">
              <div className="lg:sticky lg:top-24">
                <PostSummary gallery={photos.gallery} onReset={startOver} resetDisabled={savingPhotos} />
              </div>
              <PhotoGallery
                key={photos.key}
                gallery={photos.gallery}
                url={photos.url}
                wholeAlbum={photos.wholeAlbum}
                onOpenVideo={video => void lookUp(video.page, 'facebook', { fromGallery: true })}
                onWholeAlbum={() => void lookUp(photos.url, 'facebook', { wholeAlbum: true, fromGallery: true })}
                onReload={() => void lookUp(photos.url, 'facebook', { wholeAlbum: photos.wholeAlbum, fromGallery: true })}
                onBusyChange={setSavingPhotos}
                onSaved={() => setSavedOne(true)}
                onReport={reportPhotosProblem}
                rules={credits && rules}
                onBalance={onBalance}
                onShort={cost => {
                  setTopup({ cost })
                  refresh().catch(() => undefined)
                }}
                headingRef={photosHeadingRef}
              />
            </div>
          </div>
        )}
      </div>

      <TopupDialog
        open={topup !== null}
        onClose={() => {
          setTopup(null)
          refresh().catch(() => undefined)
        }}
        cost={topup?.cost ?? null}
        balance={credits?.balance ?? 0}
      />

      <MoreDownloadsDialog open={moreOpen} onClose={() => setMoreOpen(false)} user={user} usage={usage} />

      <FeedbackDialog
        key={feedback ? JSON.stringify(feedback) : 'closed'}
        open={feedback !== null}
        onClose={() => setFeedback(null)}
        prefill={feedback}
      />

      <Modal
        open={Boolean(authIssue)}
        onClose={() => setAuthIssue(null)}
        size="sm"
        title={sessionExpired ? 'আবার Sign in করুন' : 'Download করা যাচ্ছে না'}
        description={authIssue}
        footer={
          <>
            <button type="button" onClick={() => setAuthIssue(null)} className="btn-secondary">
              এখন না
            </button>
            <button type="button" onClick={goToSignIn} className="btn-primary" data-autofocus>
              {sessionExpired ? 'আবার Sign in করুন' : 'Sign out'}
            </button>
          </>
        }
      />
    </>
  )
}
