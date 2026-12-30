'use client'
// components/download/photoSaving.ts
//
// Saves photos of a post: as separate files, one ZIP or one PDF. The browser
// fetches them from Facebook itself, so nothing passes through our server,
// and closing the page stops it.
//
// iPhones and iPads get the share sheet instead of separate files: its "Save
// Image" puts them in the Photos app, which a download never reaches. The
// sheet only opens right after a tap, and fetching often takes longer than
// that counts for, so then the photos wait for a second tap (`ready`).
//
// While photos cost credits, they are paid before the first one is fetched,
// and the server pays back what did not get saved once it hears the outcome.

import { useEffect, useRef, useState } from 'react'
import { apiErrorMessage, isCreditError, payForPhotos, reportSavedPhotos, saveBlob, type PhotoFileFormat, type PostGallery, type PostPhoto } from '@/lib/api'
import { photoCost, type CreditRules } from '@/lib/credits'
import { countBn } from '@/lib/format'
import { PhotoFileError, fetchPhoto, inParallel, wait } from '@/lib/photos/files'
import { extensionOf, galleryName, numberName } from '@/lib/photos/names'
import { makePdf, toPdfPage, type PdfPage } from '@/lib/photos/pdf'
import { makeZip } from '@/lib/photos/zip'
import { isIos } from './hooks'

export type SaveKind = 'files' | 'zip' | 'pdf'

/** A photo and its place in the post, counted from 0. */
export interface PhotoEntry {
  photo: PostPhoto
  index: number
}

export interface SaveJob {
  kind: SaveKind
  total: number
  done: number
  /** Every photo is here; the ZIP or PDF is being written. */
  packing: boolean
}

export interface SaveOutcome {
  tone: 'success' | 'warning' | 'danger' | 'info'
  text: string
  /** Tries again what did not work. */
  retry?: () => void
  /** The photos' addresses no longer work: the post has to be looked up again. */
  expired?: boolean
}

/** Photos waiting for the tap that opens the share sheet. */
interface ReadyToShare {
  files: File[]
  failed: PhotoEntry[]
}

interface Fetched {
  entry: PhotoEntry
  blob: Blob
}

const PARALLEL = 4
/** After this many failures in a row the connection is gone, and the rest isn't tried. */
const GIVE_UP_AFTER = 8
/** Browsers drop downloads that start in the same instant. */
const BETWEEN_FILES_MS = 300
/** The browser may ask the visitor before it takes the file. */
const KEEP_MS = 120_000

const NETWORK_TEXT = 'ছবি আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।'
const EXPIRED_TEXT = 'ছবির Link-এর মেয়াদ শেষ হয়ে গেছে। Post-টি আবার আনলেই Download করা যাবে।'

/** Which photos are missing: by number, unless that would be a long list. */
function missingText(failed: PhotoEntry[]): string {
  if (failed.length > 10) return `${countBn(failed.length, 'ছবি')} আনা যায়নি।`
  return `এই ছবিগুলো আনা যায়নি: ${failed.map(({ index }) => index + 1).join(', ')}।`
}

/** Where a saved ZIP, PDF or photo ends up. */
function placeText(): string {
  return isIos() ? 'Files App → Downloads-এ পাবেন।' : 'Downloads Folder বা ব্রাউজারের Download তালিকায় দেখুন।'
}

function savedText(kind: SaveKind, count: number): string {
  if (kind !== 'files') return `${countBn(count, 'ছবি')}র ${kind.toUpperCase()} File Save হয়েছে। ${placeText()}`
  if (count === 1) return `ছবি Save হয়েছে। ${placeText()}`
  // The browser doesn't say whether it was allowed to save them all.
  return `${countBn(count, 'ছবি')} Downloads Folder-এ পাঠানো হয়েছে। কম পেলে ব্রাউজারে একাধিক File Download-এর অনুমতি (Allow) দিন, অথবা ZIP নিন।`
}

/** What the server calls it: one photo on its own is no "files". */
function formatOf(kind: SaveKind, count: number): PhotoFileFormat {
  return kind === 'files' && count === 1 ? 'photo' : kind
}

function canShare(files: File[]): boolean {
  try {
    return Boolean(navigator.canShare?.({ files }))
  } catch {
    return false
  }
}

export interface PhotoSavingOptions {
  gallery: PostGallery
  /** The link the photos were looked up with, and how. */
  url: string
  wholeAlbum: boolean
  /** Prices, while photos cost credits. */
  rules: CreditRules | null
  onBusyChange: (busy: boolean) => void
  onSaved: () => void
  /** Paying or a refund changed the balance. */
  onBalance: (balance: number) => void
  /** Not enough credits for photos that cost this many. */
  onShort: (cost: number) => void
}

/** Photos that were paid for and whose outcome the server doesn't know yet. */
interface Payment {
  charge: string
  format: PhotoFileFormat
}

export function usePhotoSaving({ gallery, url, wholeAlbum, rules, onBusyChange, onSaved, onBalance, onShort }: PhotoSavingOptions) {
  const [job, setJob] = useState<SaveJob | null>(null)
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null)
  const [ready, setReady] = useState<ReadyToShare | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  /** Files that are here but not saved yet: a retry doesn't start over. */
  const fetchedRef = useRef(new Map<string, Blob>())
  /** How many files the running job has given to the browser. */
  const savedRef = useRef(0)
  /** Bytes of those files. */
  const sizeRef = useRef(0)
  const paymentRef = useRef<Payment | null>(null)
  /** The last payment that is settled: trying the missing photos again continues it. */
  const settledRef = useRef<string | null>(null)

  /** The last report on its way: a new payment waits for it. */
  const settlingRef = useRef<Promise<void>>(Promise.resolve())

  /** Tells the server what was saved; that also pays back what wasn't. */
  function settle(count: number, size: number, format?: PhotoFileFormat): void {
    settlingRef.current = report(count, size, format)
  }

  async function report(count: number, size: number, format?: PhotoFileFormat) {
    const payment = paymentRef.current
    paymentRef.current = null
    if (!payment && !count) return
    if (payment) settledRef.current = payment.charge
    const balance = await reportSavedPhotos({
      url,
      wholeAlbum,
      count,
      format: format ?? payment?.format ?? 'files',
      size,
      charge: payment?.charge,
    })
    if (balance !== null) onBalance(balance)
  }

  const settleRef = useRef(settle)
  useEffect(() => {
    settleRef.current = settle
  })
  useEffect(
    () => () => {
      controllerRef.current?.abort()
      // Left while photos were on their way, or waiting for the share sheet.
      if (paymentRef.current) settleRef.current(savedRef.current, sizeRef.current)
    },
    [],
  )

  // Leaving now would lose the photos that are still on their way: ask first.
  const isBusy = job !== null
  useEffect(() => {
    if (!isBusy) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isBusy])

  const total = gallery.items.length
  const base = galleryName(gallery.source)

  function fileName({ entry, blob }: Fetched): string {
    const name = total > 1 ? `${base} ${numberName(entry.index, total)}` : base
    return `${name}.${extensionOf(blob.type)}`
  }

  /**
   * Fetches photos side by side and gives each to `take`, in the post's order.
   * Resolves with the ones that could not be fetched; rejects when that is
   * all of them, or when the job was stopped.
   */
  async function eachPhoto(entries: PhotoEntry[], signal: AbortSignal, take: (fetched: Fetched) => void | Promise<void>): Promise<PhotoEntry[]> {
    const failed: PhotoEntry[] = []
    let problem: PhotoFileError | null = null
    let failuresInARow = 0
    let done = 0
    let turn: Promise<unknown> = Promise.resolve()

    const one = async (entry: PhotoEntry, before: Promise<unknown>) => {
      const { src } = entry.photo
      let blob = fetchedRef.current.get(src)
      if (!blob && failuresInARow < GIVE_UP_AFTER) {
        try {
          blob = await fetchPhoto(src, signal)
          fetchedRef.current.set(src, blob)
          failuresInARow = 0
        } catch (error) {
          if (!(error instanceof PhotoFileError)) throw error
          problem = error
          failuresInARow += 1
        }
      }
      if (!blob) failed.push(entry)
      await before
      signal.throwIfAborted()
      if (blob) await take({ entry, blob })
      done += 1
      setJob(current => current && { ...current, done })
    }

    await inParallel(entries, PARALLEL, entry => {
      const mine = one(entry, turn)
      turn = mine.catch(() => undefined)
      return mine
    })
    if (problem && failed.length === entries.length) throw problem
    return failed.sort((a, b) => a.index - b.index)
  }

  /** Tells the server and the page, and lets go of files that are no longer needed. */
  function recordSaved(kind: SaveKind, count: number, size: number, failed: PhotoEntry[]) {
    if (!failed.length) fetchedRef.current.clear()
    settle(count, size, formatOf(kind, count))
    onSaved()
  }

  /** What to say once something was saved; `again` are the photos a retry needs. */
  function outcomeOf(text: string, failed: PhotoEntry[], kind: SaveKind, again: PhotoEntry[]): SaveOutcome {
    if (!failed.length) return { tone: 'success', text }
    return { tone: 'warning', text: `${text} ${missingText(failed)}`, retry: () => void save(kind, again, true) }
  }

  async function saveSeparately(entries: PhotoEntry[], signal: AbortSignal): Promise<SaveOutcome> {
    const failed = await eachPhoto(entries, signal, async fetched => {
      saveBlob(fetched.blob, fileName(fetched), KEEP_MS)
      fetchedRef.current.delete(fetched.entry.photo.src)
      savedRef.current += 1
      sizeRef.current += fetched.blob.size
      if (savedRef.current < entries.length) await wait(BETWEEN_FILES_MS)
    })
    const count = savedRef.current
    recordSaved('files', count, sizeRef.current, failed)
    return outcomeOf(savedText('files', count), failed, 'files', failed)
  }

  /** null: the share sheet did not open yet, or was closed. */
  async function openShareSheet(photos: ReadyToShare): Promise<SaveOutcome | null> {
    const { files, failed } = photos
    try {
      await navigator.share({ files })
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      if (name === 'NotAllowedError' || name === 'AbortError') {
        setReady(photos)
        return null
      }
      settle(0, 0)
      return { tone: 'danger', text: 'এই ব্রাউজারে ছবিগুলো একসাথে Save করা গেল না। ZIP নির্বাচন করুন।' }
    }
    recordSaved('files', files.length, files.reduce((sum, file) => sum + file.size, 0), failed)
    return outcomeOf('হয়ে গেছে। মেনুতে “Save Image” বেছে নিয়ে থাকলে Photos App-এ পাবেন।', failed, 'files', failed)
  }

  async function saveFiles(entries: PhotoEntry[], signal: AbortSignal): Promise<SaveOutcome | null> {
    if (isIos()) {
      const files: File[] = []
      const failed = await eachPhoto(entries, signal, fetched => {
        files.push(new File([fetched.blob], fileName(fetched), { type: fetched.blob.type }))
      })
      if (canShare(files)) return openShareSheet({ files, failed })
    }
    return saveSeparately(entries, signal)
  }

  async function saveTogether(kind: 'zip' | 'pdf', entries: PhotoEntry[], signal: AbortSignal): Promise<SaveOutcome> {
    const fetched: Fetched[] = []
    const failed = await eachPhoto(entries, signal, photo => {
      fetched.push(photo)
    })
    setJob(current => current && { ...current, packing: true })
    let file: Blob
    let count = fetched.length
    if (kind === 'zip') {
      file = await makeZip(fetched.map(({ entry, blob }) => ({ name: `${numberName(entry.index, total)}.${extensionOf(blob.type)}`, blob })))
    } else {
      const pages: PdfPage[] = []
      for (const { entry, blob } of fetched) {
        signal.throwIfAborted()
        try {
          pages.push(await toPdfPage(blob))
        } catch {
          failed.push(entry) // a picture this browser can't read
        }
      }
      if (!pages.length) throw new PhotoFileError('network')
      count = pages.length
      file = makePdf(pages, base)
    }
    signal.throwIfAborted()
    saveBlob(file, `${base}.${kind}`, KEEP_MS)
    recordSaved(kind, count, file.size, failed)
    return outcomeOf(savedText(kind, count), failed, kind, entries)
  }

  /** Pays for the photos; resolves with what to show when that did not work. */
  async function pay(kind: SaveKind, count: number, again: boolean, signal: AbortSignal): Promise<{ outcome: SaveOutcome | null } | null> {
    const format = formatOf(kind, count)
    try {
      const paid = await payForPhotos({ url, wholeAlbum, count, format, after: again ? settledRef.current : null })
      if (paid.charge) paymentRef.current = { charge: paid.charge, format }
      if (paid.balance !== null) onBalance(paid.balance)
      // Cancelled while the payment was on its way.
      if (signal.aborted) settle(0, 0)
      return null
    } catch (error) {
      if (signal.aborted) return null
      if (isCreditError(error)) {
        onShort(rules ? photoCost(rules, count) : 0)
        return { outcome: null }
      }
      return { outcome: { tone: 'danger', text: apiErrorMessage(error, NETWORK_TEXT) } }
    }
  }

  /** `again`: a second try at photos that are missing from what was already paid. */
  async function save(kind: SaveKind, entries: PhotoEntry[], again = false) {
    if (controllerRef.current || !entries.length) return
    const controller = new AbortController()
    const { signal } = controller
    controllerRef.current = controller
    savedRef.current = 0
    sizeRef.current = 0
    setOutcome(null)
    setReady(null)
    setJob({ kind, total: entries.length, done: 0, packing: false })
    onBusyChange(true)

    let result: SaveOutcome | null
    if (rules) {
      if (paymentRef.current) settle(0, 0) // photos that were ready to share, but never were
      await settlingRef.current
      if (controllerRef.current !== controller) return
      const refused = await pay(kind, entries.length, again, signal)
      if (controllerRef.current !== controller) return
      if (refused) {
        controllerRef.current = null
        setJob(null)
        setOutcome(refused.outcome)
        onBusyChange(false)
        return
      }
    }
    try {
      result = await (kind === 'files' ? saveFiles(entries, signal) : saveTogether(kind, entries, signal))
    } catch (error) {
      if (controllerRef.current !== controller || signal.aborted) return
      settle(savedRef.current, sizeRef.current)
      const expired = error instanceof PhotoFileError && error.problem === 'expired'
      result = expired
        ? { tone: 'danger', text: EXPIRED_TEXT, expired }
        : { tone: 'danger', text: NETWORK_TEXT, retry: () => void save(kind, entries, true) }
    }
    if (controllerRef.current !== controller) return // cancel() has said so already
    controllerRef.current = null
    setJob(null)
    setOutcome(result)
    onBusyChange(false)
  }

  function cancel() {
    const controller = controllerRef.current
    if (!controller) return
    controllerRef.current = null
    controller.abort()
    if (paymentRef.current) settle(savedRef.current, sizeRef.current)
    setJob(null)
    setOutcome({
      tone: 'info',
      text: savedRef.current ? `থামানো হয়েছে। ${countBn(savedRef.current, 'ছবি')} আগেই Save হয়েছে।` : 'থামানো হয়েছে।',
    })
    onBusyChange(false)
  }

  /** The second tap on an iPhone or iPad. */
  async function shareReady() {
    if (!ready) return
    const result = await openShareSheet(ready)
    if (!result) return
    setReady(null)
    setOutcome(result)
  }

  function dismiss() {
    if (ready) settle(0, 0)
    setReady(null)
    setOutcome(null)
  }

  return { job, outcome, readyCount: ready?.files.length ?? 0, save, cancel, shareReady, dismiss }
}
