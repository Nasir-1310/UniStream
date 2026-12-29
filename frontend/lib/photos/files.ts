// frontend/lib/photos/files.ts
//
// Brings photos from Facebook's file servers into the browser. They allow
// every site to read their public files, so photos never pass through ours.

import { pictureType } from './names'

/** 'expired': the link no longer works, the post has to be looked up again. 'network': worth another try. */
export type PhotoFileProblem = 'expired' | 'network'

export class PhotoFileError extends Error {
  readonly problem: PhotoFileProblem

  constructor(problem: PhotoFileProblem) {
    super(problem)
    this.problem = problem
  }
}

/** Facebook's general file server. It has every photo its regional ones have. */
const GENERAL_HOST = 'scontent.xx.fbcdn.net'

/**
 * The same photo on Facebook's general file server. The addresses we get
 * belong to a server near ours; on a few networks that one can't be reached.
 * null when there is no other address to try.
 */
export function otherAddress(url: string): string | null {
  try {
    const other = new URL(url)
    if (!other.hostname.endsWith('.fbcdn.net') || other.hostname === GENERAL_HOST) return null
    other.hostname = GENERAL_HOST
    return other.href
  } catch {
    return null
  }
}

/** Give up on a connection that sends nothing for this long. */
const STALL_MS = 30_000

function abortError(): DOMException {
  return new DOMException('Stopped', 'AbortError')
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function load(url: string, signal: AbortSignal): Promise<Blob> {
  const stop = new AbortController()
  const onAbort = () => stop.abort()
  signal.addEventListener('abort', onAbort)
  let timer = setTimeout(onAbort, STALL_MS)
  try {
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal })
    if (!response.ok || !response.body) {
      throw new PhotoFileError(response.status === 403 || response.status === 410 ? 'expired' : 'network')
    }
    const reader = response.body.getReader()
    const parts: BlobPart[] = []
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      clearTimeout(timer)
      timer = setTimeout(onAbort, STALL_MS)
      parts.push(value)
    }
    const blob = new Blob(parts)
    const type = await pictureType(blob)
    // An error page with status 200 is not a photo.
    if (!type) throw new PhotoFileError('network')
    return new Blob([blob], { type })
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
  }
}

/**
 * One photo as a Blob with the right type. Tries three times, the second time
 * on Facebook's general file server. Rejects with a PhotoFileError, or an
 * AbortError once `signal` fires.
 */
export async function fetchPhoto(url: string, signal: AbortSignal): Promise<Blob> {
  let problem: PhotoFileProblem = 'network'
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt) await wait(800 * attempt)
    if (signal.aborted) throw abortError()
    try {
      return await load(attempt === 1 ? otherAddress(url) ?? url : url, signal)
    } catch (error) {
      if (signal.aborted) throw abortError()
      problem = error instanceof PhotoFileError ? error.problem : 'network'
      if (problem === 'expired') break // an expired link stays expired
    }
  }
  throw new PhotoFileError(problem)
}

/** Runs `work` on every entry, at most `limit` at a time, starting in order. */
export async function inParallel<T>(entries: T[], limit: number, work: (entry: T, index: number) => Promise<void>): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < entries.length) {
      const index = next
      next += 1
      await work(entries[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, entries.length) }, worker))
}
