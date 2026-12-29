// api.js: talks to the UniStream server, the same way the website does.
//
// A download takes two steps: a ticket (the server checks the account and
// today's limit), then a progress stream that ends with a token for the file.

import { CONFIG } from '../config.js';

const REQUEST_TIMEOUT_MS = 120_000;
/** The stream says something four times a second, so this long a silence means it is gone. */
const SILENCE_MS = 25_000;
const MAX_RECONNECTS = 8;
/** How older servers say that a download is no longer running. */
const GONE = /interrupted for too long|stopped while the page was away/i;

/**
 * A request that failed.
 * `status`: the HTTP status, 0 when there was no answer.
 * `code`: 'offline', 'timeout', 'network' or 'dropped' without an answer, or
 *         what the download stream said: 'auth', 'limit', 'platform', 'busy', 'gone'.
 * `detail`: the server's own words, in English.
 */
export class ApiError extends Error {
  constructor(status, detail = null, code = null) {
    super(detail ?? code ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.code = code;
  }

  /** Today's downloads are used up, or turned off for this account. */
  get isDailyLimit() {
    return this.code === 'limit' || (this.status === 429 && /downloads? for today|downloads are turned off/i.test(this.detail ?? ''));
  }
}

function detailOf(body) {
  const detail = body?.detail ?? body?.message;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (Array.isArray(detail)) {
    const parts = detail.map(item => item?.msg ?? item).filter(text => typeof text === 'string' && text);
    if (parts.length) return parts.map(text => text.replace(/^Value error, /, '')).join(' ');
  }
  return null;
}

const abortError = () => new DOMException('Stopped', 'AbortError');

const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); reject(abortError()); }, { once: true });
  });

/** The events of a text/event-stream body. Ends when the stream does; throws when it falls silent. */
export async function* readEvents(body, silenceMs = SILENCE_MS) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      let timer;
      const silence = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('The stream fell silent')), silenceMs); });
      const { done, value } = await Promise.race([reader.read(), silence]).finally(() => clearTimeout(timer));
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop();
      for (const block of blocks) {
        const text = block.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!text) continue; // a comment that only keeps the connection open
        let event;
        try {
          event = JSON.parse(text);
        } catch {
          continue;
        }
        if (typeof event?.status === 'string') yield event;
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

export function createApi({ origin = CONFIG.api, fetch = globalThis.fetch.bind(globalThis), reconnectDelayMs = 2000, silenceMs = SILENCE_MS } = {}) {
  async function request(path, { method = 'GET', body, token, signal, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    const late = AbortSignal.timeout(timeoutMs);
    let response;
    let data = null;
    try {
      response = await fetch(origin + path, {
        method,
        headers: {
          accept: 'application/json',
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'omit',
        cache: 'no-store',
        signal: signal ? AbortSignal.any([signal, late]) : late,
      });
      data = await response.json().catch(error => {
        if (error instanceof SyntaxError) return null;
        throw error;
      });
    } catch (error) {
      if (signal?.aborted) throw abortError();
      if (late.aborted) throw new ApiError(0, null, 'timeout');
      throw new ApiError(0, null, globalThis.navigator?.onLine === false ? 'offline' : 'network');
    }
    if (!response.ok) throw new ApiError(response.status, detailOf(data));
    return data;
  }

  return {
    origin,
    /** → { token, user } */
    login: (login, password) => request('/auth/login', { method: 'POST', body: { login, password } }),
    /** → { user }, with today's usage */
    me: token => request('/auth/me', { token, timeoutMs: 30_000 }),
    /** → { title, thumbnail, duration, uploader, formats, notice, source… } */
    videoInfo: (url, { token, signal } = {}) => request('/video-info', { method: 'POST', body: { url }, token, signal }),
    fileUrl: fileToken => `${origin}/download/file?token=${encodeURIComponent(fileToken)}`,

    /**
     * Runs one download on the server. Resolves with { token, usage } once the
     * file is ready; rejects with an ApiError. A dropped connection picks up the
     * same download again: the server keeps it for ten minutes.
     */
    async download({ url, format, source, token, signal, onProgress = () => {} }) {
      const height = format.type === 'video' ? parseInt(format.resolution, 10) || null : null;
      const newTicket = async () => {
        const body = { url, format_id: format.format_id, ext: format.ext, height, source: source || null };
        const { ticket } = await request('/download/ticket', { method: 'POST', token, signal, body });
        return `/download/progress?ticket=${encodeURIComponent(ticket)}`;
      };

      let address = await newTicket();
      let resume = null;
      let reconnects = 0;
      let renewed = false;
      for (;;) {
        try {
          const response = await fetch(origin + address, { headers: { accept: 'text/event-stream' }, credentials: 'omit', cache: 'no-store', signal });
          if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
          for await (const event of readEvents(response.body, silenceMs)) {
            reconnects = 0;
            if (event.job_id && event.resume) resume = `/download/progress?job=${encodeURIComponent(event.job_id)}&resume=${encodeURIComponent(event.resume)}`;
            if (event.status === 'complete') {
              if (!event.token) throw new ApiError(0, null, 'gone');
              return { token: event.token, usage: event.usage ?? null };
            }
            if (event.status === 'error') {
              const code = event.code === 'auth' && GONE.test(event.error ?? '') ? 'gone' : event.code ?? null;
              throw new ApiError(0, event.error ?? null, code);
            }
            onProgress(event);
          }
        } catch (error) {
          if (signal?.aborted) throw abortError();
          if (error instanceof ApiError) {
            // Usually the ticket ran out before the stream opened. A new one
            // fixes that; a real account problem comes back from the ticket request.
            if (error.code !== 'auth' || renewed || resume) throw error;
            renewed = true;
            address = await newTicket();
            continue;
          }
        }
        if (!resume || reconnects >= MAX_RECONNECTS) throw new ApiError(0, null, globalThis.navigator?.onLine === false ? 'offline' : 'dropped');
        reconnects += 1;
        await wait(reconnectDelayMs * reconnects, signal);
        address = resume;
      }
    },
  };
}

// ── What someone signs in with ───────────────────────────────────────────────

const latinDigits = text => text.replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));

/**
 * An email address or phone number in the form the server expects, or null.
 * Bangladeshi numbers work as 01…, 8801… and +8801…, in Bangla digits too.
 */
export function normalizeLogin(input) {
  const value = latinDigits(String(input ?? '').trim());
  if (value.includes('@')) {
    const email = value.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/.test(email) ? email : null;
  }
  let phone = value.replace(/[\s\-().]/g, '');
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  const local = /^(?:\+?880)?0?(1[3-9]\d{8})$/.exec(phone);
  if (local) return `+880${local[1]}`;
  return /^\+(?!880)[1-9]\d{6,14}$/.test(phone) ? phone : null;
}
