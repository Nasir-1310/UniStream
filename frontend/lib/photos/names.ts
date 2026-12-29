// frontend/lib/photos/names.ts
//
// File names for saved photos: they say what the photo is, sort in order, and
// are valid on Windows, macOS, Linux, Android and iPhone.

/** Names Windows keeps for itself. */
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i
/** Invisible characters: Chrome refuses file names that contain them. */
const INVISIBLE = new RegExp('\\p{C}+', 'gu')

function trimEnds(value: string): string {
  return value.replace(/^[\s.~]+|[\s.~]+$/g, '')
}

/** Text as a safe file name of at most `max` characters, cut between words where that is possible. */
export function safeName(text: string | null | undefined, max = 60, fallback = 'facebook'): string {
  const clean = trimEnds(
    (text ?? '')
      .normalize('NFC')
      .replace(/[\\/:*?"<>|%\s]+/g, ' ')
      .replace(INVISIBLE, ''),
  )
  const letters = Array.from(clean) // whole characters: never half an emoji
  let short = letters.slice(0, max).join('')
  if (letters.length > max) {
    const space = short.lastIndexOf(' ')
    if (space > max * 0.6) short = short.slice(0, space)
  }
  short = trimEnds(short)
  if (!short) return fallback
  return RESERVED.test(short) ? `_${short}` : short
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0')
}

/** Seconds since 1970 → "2026-12-28" in the visitor's time zone; '' when unknown. */
export function dayOf(seconds: number | null | undefined): string {
  if (!seconds) return ''
  const date = new Date(seconds * 1000)
  return Number.isNaN(date.getTime()) ? '' : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "FIFA World Cup 2026-12-28 075149": readable, and different for every post. */
export function galleryName(source: { id?: string | null; author?: string; title?: string; time?: number | null }): string {
  const id = (source.id ?? '').replace(/\D/g, '').slice(-6)
  const title = source.author || source.title || 'Facebook'
  return [safeName(title, 40, 'Facebook'), dayOf(source.time), id].filter(Boolean).join(' ')
}

/** 0 of 16 → "01", 4 of 250 → "005": files sort in order everywhere. */
export function numberName(index: number, total: number): string {
  return pad(index + 1, Math.max(2, String(total).length))
}

/** The type of a picture ("image/jpeg") by its own bytes; null when it is none, for example an error page. */
export async function pictureType(blob: Blob): Promise<string | null> {
  const head = Array.from(new Uint8Array(await blob.slice(0, 16).arrayBuffer()))
  const text = String.fromCharCode.apply(null, head)
  if (text.startsWith('\xff\xd8')) return 'image/jpeg'
  if (text.startsWith('\x89PNG')) return 'image/png'
  if (text.startsWith('GIF8')) return 'image/gif'
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'image/webp'
  if (/^ftypavi[fs]/.test(text.slice(4))) return 'image/avif'
  return null
}

/** "image/jpeg" → "jpg". */
export function extensionOf(type: string): string {
  const name = type.replace(/^image\//, '')
  return !name || name === 'jpeg' ? 'jpg' : name
}
