// save.js: writes photos, videos and archives to the user's Downloads folder.

import { sniffExtension } from './names.js';
import { jpegInfo } from './pdf.js';

/** `code`: the browser's reason ('USER_CANCELED', 'NETWORK_FAILED', 'SERVER_FORBIDDEN', 'FILE_NO_SPACE'…). */
export class SaveError extends Error {
  constructor(code) {
    super(code);
    this.name = 'SaveError';
    this.code = code;
  }
}

const abortError = () => new DOMException('Stopped', 'AbortError');
const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });
const STALL_MS = 30_000;

/** Runs `work` on every entry, a few at a time and in order. */
export async function inParallel(entries, limit, work) {
  let index = 0;
  const worker = async () => {
    while (index < entries.length) {
      const at = index;
      index += 1;
      await work(entries[at], at);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, entries.length) }, worker));
}

/**
 * One file as a Blob. Tries three times, and gives up on a connection that
 * sends nothing for 30 seconds. An answer that is not a picture or video
 * (an error page) counts as a failure.
 */
export async function fetchFile(url, { signal, onBytes = () => {} } = {}) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (signal?.aborted) throw abortError();
    if (attempt) await wait(800 * attempt);
    const stall = new AbortController();
    let timer = setTimeout(() => stall.abort(), STALL_MS);
    let received = 0;
    try {
      const response = await fetch(url, { credentials: 'omit', signal: signal ? AbortSignal.any([signal, stall.signal]) : stall.signal });
      if (!response.ok) throw new SaveError(response.status === 403 || response.status === 410 ? 'SERVER_FORBIDDEN' : `SERVER_${response.status}`);
      const counter = new TransformStream({
        transform(chunk, controller) {
          clearTimeout(timer);
          timer = setTimeout(() => stall.abort(), STALL_MS);
          received += chunk.byteLength;
          onBytes(chunk.byteLength);
          controller.enqueue(chunk);
        },
      });
      const blob = await new Response(response.body.pipeThrough(counter)).blob();
      if (!(await sniffExtension(blob))) throw new SaveError('SERVER_BAD_CONTENT');
      return blob;
    } catch (error) {
      if (signal?.aborted) throw abortError();
      onBytes(-received);
      lastError = error instanceof SaveError ? error : new SaveError('NETWORK_FAILED');
      // An expired link stays expired.
      if (lastError.code === 'SERVER_FORBIDDEN') break;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

/** A photo the PDF can hold: { blob, width, height, channels }. JPEGs stay as they are; the rest is converted. */
export async function toPdfPage(blob) {
  const info = jpegInfo(new Uint8Array(await blob.arrayBuffer()));
  if (info && (info.channels === 1 || info.channels === 3)) return { blob, ...info };
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const jpeg = await new Promise(resolve => { canvas.toBlob(resolve, 'image/jpeg', 0.95); });
  return { blob: jpeg, width: canvas.width, height: canvas.height, channels: 3 };
}

export function createSaver(api) {
  /** Browsers without the downloads API (some phones) still know a link's `download`. */
  function saveByLink(href, name) {
    const link = document.createElement('a');
    link.href = href;
    link.download = name?.split('/').at(-1) ?? '';
    document.body.append(link);
    link.click();
    link.remove();
  }

  async function start(url, name) {
    const options = { url, conflictAction: 'uniquify', saveAs: false };
    if (!name) return api.downloads.download(options);
    try {
      return await api.downloads.download({ ...options, filename: name });
    } catch (error) {
      // A name this system does not accept must not stop the file itself.
      if (!/filename/i.test(error?.message ?? '')) throw error;
      const plain = name.split('/').map(part => part.replace(/[^\w.-]+/g, '_')).join('/');
      return api.downloads.download({ ...options, filename: plain });
    }
  }

  function finished(id, { signal, onProgress }) {
    return new Promise((resolve, reject) => {
      let timer;
      const settle = (done, value) => {
        clearInterval(timer);
        api.downloads.onChanged.removeListener(onChanged);
        signal?.removeEventListener('abort', onAbort);
        done(value);
      };
      const check = async () => {
        const [item] = await api.downloads.search({ id }).catch(() => []);
        if (!item) settle(reject, new SaveError('USER_CANCELED'));
        else if (item.state === 'complete') settle(resolve, item);
        else if (item.state === 'interrupted') settle(reject, signal?.aborted ? abortError() : new SaveError(item.error ?? 'NETWORK_FAILED'));
        else onProgress?.({ received: item.bytesReceived, total: item.totalBytes > 0 ? item.totalBytes : null });
      };
      const onChanged = change => { if (change.id === id && change.state) check(); };
      const onAbort = () => { api.downloads.cancel(id).catch(() => {}); settle(reject, abortError()); };
      api.downloads.onChanged.addListener(onChanged);
      signal?.addEventListener('abort', onAbort, { once: true });
      timer = setInterval(check, 500);
      check();
    });
  }

  /**
   * Saves one file and resolves once it is completely on disk.
   * `name` may contain a folder ("UniStream/Post/01.jpg"); without one the
   * server's own file name is used.
   */
  async function save({ url, blob, name, signal, onProgress }) {
    if (signal?.aborted) throw abortError();
    const href = blob ? URL.createObjectURL(blob) : url;
    try {
      if (!api.downloads?.download) {
        saveByLink(href, name);
        await wait(1500);
        return null;
      }
      return await finished(await start(href, name), { signal, onProgress });
    } finally {
      if (blob) setTimeout(() => URL.revokeObjectURL(href), 60_000);
    }
  }

  /**
   * Saves many files. Resolves with { saved, failed: [{ file, code }], last };
   * `last` is the browser's record of one of the saved files. One bad file does
   * not stop the others. Stops early when the user cancels one in the browser's
   * own "Save as" window. `onBytes(file, { received, total })` follows each file.
   */
  async function saveAll(files, { signal, onProgress = () => {}, onBytes } = {}) {
    let saved = 0;
    let failed = [];
    let last = null;
    let declined = false;
    const attempt = async list => {
      failed = [];
      await inParallel(list, 4, async file => {
        if (signal?.aborted) throw abortError();
        if (declined) return failed.push({ file, code: 'USER_CANCELED' });
        try {
          last = (await save({ url: file.url, name: file.name, signal, onProgress: onBytes && (bytes => onBytes(file, bytes)) })) ?? last;
          saved += 1;
        } catch (error) {
          if (signal?.aborted) throw abortError();
          const code = error instanceof SaveError ? error.code : 'FAILED';
          if (code === 'USER_CANCELED') declined = true;
          failed.push({ file, code });
        }
        onProgress({ saved, failed: failed.length });
        return undefined;
      });
    };
    await attempt(files);
    const again = failed.filter(({ code }) => !['USER_CANCELED', 'SERVER_FORBIDDEN', 'FILE_NO_SPACE'].includes(code));
    if (again.length && !declined) {
      const rest = failed.filter(entry => !again.includes(entry));
      await attempt(again.map(({ file }) => file));
      failed.push(...rest);
    }
    return { saved, failed, last };
  }

  return { save, saveAll };
}
