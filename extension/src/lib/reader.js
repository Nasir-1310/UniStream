// reader.js: fetches Facebook pages with the user's own Facebook session.
//
// Two ways in, both read-only and both inside the user's browser:
//   tab     from a Facebook tab that is already open, exactly as that tab sees
//           Facebook (this also covers Firefox containers)
//   direct  from the extension's own page, when no such tab is open
// Cookies are never read or passed on; the browser attaches them itself.

import { FacebookProblem, unlessStopped } from './collect.js';
import { readPage } from './facebook.js';

const TIMEOUT_MS = 30_000;
const FILE_TIMEOUT_MS = 8_000;
const ACCEPT = 'text/html,application/xhtml+xml';
const TAB_URL = /^https:\/\/(?:www|web)\.facebook\.com\//;

/** Runs inside the Facebook tab, so it can use nothing from this file. */
async function fetchFromTab(address, accept) {
  try {
    const url = new URL(address);
    // Same host as the tab (www or web): anything else would be cross-site.
    if (/(^|\.)facebook\.com$/.test(url.hostname)) url.host = location.host;
    const get = globalThis.content?.fetch ?? fetch; // Firefox: ask as the page itself
    const response = await get(url.href, { credentials: 'include', headers: { accept }, redirect: 'follow' });
    return { url: response.url, status: response.status, html: await response.text() };
  } catch (error) {
    return { error: String(error) };
  }
}

const timeout = (promise, ms) => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Timed out')), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

/** The Facebook tab to read through: the one the user came from, else the one used last. */
async function findTab(api, preferred) {
  const isUsable = tab => tab && !tab.discarded && !tab.frozen && TAB_URL.test(tab.url ?? '');
  if (preferred) {
    const tab = await api.tabs.get(preferred).catch(() => null);
    if (isUsable(tab)) return tab.id;
  }
  const tabs = await api.tabs.query({ url: ['https://www.facebook.com/*', 'https://web.facebook.com/*'] }).catch(() => []);
  const ready = tabs.filter(tab => isUsable(tab) && tab.status === 'complete');
  return ready.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]?.id ?? null;
}

export function createReader({ api, tabId = null }) {
  /** Which way showed content; used for every later page. */
  let chosen = null;
  let tab;

  const ways = {
    async tab(url) {
      const [answer] = await timeout(
        api.scripting.executeScript({ target: { tabId: tab }, func: fetchFromTab, args: [url, ACCEPT] }),
        TIMEOUT_MS,
      );
      if (!answer?.result || answer.result.error) throw new Error(answer?.result?.error ?? 'No answer from the Facebook tab');
      return answer.result;
    },
    async direct(url, signal) {
      const signals = [AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])];
      const response = await fetch(url, {
        credentials: 'include',
        headers: { accept: ACCEPT },
        redirect: 'follow',
        signal: AbortSignal.any(signals),
      });
      return { url: response.url, status: response.status, html: await response.text() };
    },
  };

  const stopIfAborted = signal => {
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
  };

  return {
    /** Fetches and reads one page. Rejects with a FacebookProblem 'offline' or 'blocked'. */
    async page(url, { signal } = {}) {
      stopIfAborted(signal);
      if (tab === undefined) tab = await findTab(api, tabId);
      const order = chosen === 'direct' || !tab ? ['direct', ...(tab && !chosen ? ['tab'] : [])] : ['tab', 'direct'];
      let best = null;
      for (const way of order) {
        // Once one way works, the other is only for when it breaks.
        if (best && chosen) break;
        try {
          const answer = await unlessStopped(ways[way](url, signal), signal);
          if (answer.status === 429) throw new FacebookProblem('blocked');
          if (answer.status >= 500) throw new Error(`Facebook answered ${answer.status}`);
          const page = readPage(answer.html, answer.url || url, answer.status);
          if (page.redirect || (!page.problem && page.data.length)) {
            chosen ??= way;
            return page;
          }
          // Signed in beats signed out: that answer says more about the content.
          if (!best || (page.signedIn && !best.signedIn)) best = page;
        } catch (error) {
          stopIfAborted(signal);
          if (error instanceof FacebookProblem) throw error;
          if (way === 'tab') {
            // The tab was closed or moved on: go on without it.
            tab = null;
            chosen = null;
          }
        }
      }
      if (!best) throw new FacebookProblem('offline');
      return best;
    },
    /** Whether Facebook's file server has this picture. (Only its headers are asked for.) */
    async hasPicture(url, { signal } = {}) {
      try {
        const signals = [AbortSignal.timeout(FILE_TIMEOUT_MS), ...(signal ? [signal] : [])];
        const response = await fetch(url, { method: 'HEAD', credentials: 'omit', signal: AbortSignal.any(signals) });
        return response.ok && /^image\//.test(response.headers.get('content-type') ?? '');
      } catch {
        stopIfAborted(signal);
        return false;
      }
    },
    get way() {
      return chosen;
    },
  };
}
