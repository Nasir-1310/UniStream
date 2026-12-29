// names.js: file and folder names that work on Windows, macOS, Linux and Android.

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * Text as a safe name of at most `max` characters. Invisible characters go
 * too: Chrome refuses file names that contain them.
 */
export function safeName(text, { max = 60, fallback = 'facebook' } = {}) {
  const trimEnds = value => value.replace(/^[\s.~]+|[\s.~]+$/gu, '');
  const clean = trimEnds(
    String(text ?? '')
      .normalize('NFC')
      .replace(/[\\/:*?"<>|%\s]+/gu, ' ')
      .replace(/\p{C}+/gu, ''),
  );
  const letters = Array.from(clean);
  let short = letters.slice(0, max).join('');
  if (letters.length > max) {
    const space = short.lastIndexOf(' ');
    if (space > max * 0.6) short = short.slice(0, space);
  }
  short = trimEnds(short);
  if (!short) return fallback;
  return RESERVED.test(short) ? `_${short}` : short;
}

const pad = (number, width = 2) => String(number).padStart(width, '0');

/** Seconds since 1970 → "2026-12-28" in the user's time zone. */
export function dayOf(seconds) {
  if (!seconds) return '';
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? '' : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "FIFA World Cup 2026-12-28 075149": readable, and different for every post. */
export function sourceName(source) {
  const id = String(source?.id ?? '').replace(/\D/g, '').slice(-6);
  const title = source?.author || source?.title || 'Facebook';
  return [safeName(title, { max: 40, fallback: 'Facebook' }), dayOf(source?.time), id].filter(Boolean).join(' ');
}

/** "01", "02"… or "001"… so that files sort in order everywhere. */
export function numberName(index, total) {
  return pad(index + 1, Math.max(2, String(total).length));
}

/** The extension of a Facebook file, from its address. The path can say .png while `stp` asks for a JPEG. */
export function extensionOf(url, type) {
  if (type === 'video') return 'mp4';
  try {
    const { pathname, searchParams } = new URL(url);
    const converted = /(?:^|_)dst-(jpe?g|png|webp|gif)/i.exec(searchParams.get('stp') ?? '')?.[1];
    const extension = (converted ?? /\.(jpe?g|png|webp|gif)$/i.exec(pathname)?.[1] ?? 'jpg').toLowerCase();
    return extension === 'jpeg' ? 'jpg' : extension;
  } catch {
    return 'jpg';
  }
}

/** The extension the bytes themselves call for, or null. */
export async function sniffExtension(blob) {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const ascii = String.fromCharCode(...head);
  if (head[0] === 0xff && head[1] === 0xd8) return 'jpg';
  if (ascii.startsWith('\x89PNG')) return 'png';
  if (ascii.startsWith('GIF8')) return 'gif';
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'webp';
  if (ascii.slice(4, 8) === 'ftyp') return /^(?:avif|avis)/.test(ascii.slice(8)) ? 'avif' : 'mp4';
  return null;
}
