// walk.js: a second way to a post's photos, for the day Facebook changes how its
// pages carry their data. It opens Facebook's own photo viewer in a visible tab
// and pages through it, noting the photo on screen each time. Slower, and photos
// only, so it is offered when reading the page's data gives nothing.

import { isFacebookFile } from './facebook.js';
import { isPostSet, photoPageUrl, setPageUrl } from './links.js';

const POLL_MS = 150;

// ── These run inside the Facebook tab, so they can use nothing from this file ──

/** The photo on screen: { address, src, width, height, alt }. `src` is empty until it has loaded. */
function lookAtViewer() {
  const image =
    document.querySelector('[data-pagelet="MediaViewerPhoto"] img[data-visualcompletion="media-vc-image"]') ??
    document.querySelector('img[data-visualcompletion="media-vc-image"]');
  const isLoaded = Boolean(image?.complete && image.naturalWidth);
  return { address: location.href, src: isLoaded ? image.src : '', width: image?.naturalWidth ?? 0, height: image?.naturalHeight ?? 0, alt: image?.alt ?? '' };
}

/** Presses "next" in the viewer (the last of its two arrows). False when there is none. */
function pressNext() {
  const arrows = document.querySelectorAll('[data-name="media-viewer-nav-container"] div[data-visualcompletion="ignore-dynamic"] > div[role="button"]');
  arrows[arrows.length - 1]?.click();
  return arrows.length > 0;
}

/** The first photo link of a post or album page; inside `set` when it is known. */
function findPhotoLink(set) {
  const links = [...document.querySelectorAll('a[href*="fbid="], a[href*="/photos/"]')].map(link => link.href).filter(href => /\/photos?(?:\.php)?[/?]/.test(href));
  return links.find(href => set && decodeURIComponent(href).includes(`set=${set}`)) ?? links.find(href => /set=(?:pcb|gm|pob)\./.test(href)) ?? links[0] ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────

const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });

const photoId = address => {
  const url = new URL(address);
  return url.searchParams.get('fbid') ?? url.pathname.split('/').filter(part => /^\d+$/.test(part)).at(-1) ?? null;
};

/**
 * target: from links.js ('post', 'set', 'photo' or 'album').
 * Resolves like collectSet(): { items, complete, reason, missing }.
 */
export async function walkViewer(target, { api, signal, onProgress = () => {}, max = 1000, patienceMs = 15_000 }) {
  const address = target.kind === 'post' ? target.url : target.id ? photoPageUrl(target.id, target.set, target.extra) : setPageUrl(target.set);
  const home = await api.tabs.getCurrent();
  const tab = await api.tabs.create({ url: address, active: true });
  const run = async (func, ...args) => {
    const [answer] = await api.scripting.executeScript({ target: { tabId: tab.id }, func, args });
    return answer?.result ?? null;
  };
  /** The first useful answer of `look`, or null when it takes too long, the user stops, or closes the tab. */
  const until = async look => {
    const end = Date.now() + patienceMs;
    while (Date.now() < end && !signal?.aborted) {
      const isOpen = await api.tabs.get(tab.id).then(() => true, () => false);
      if (!isOpen) return null;
      // While the tab goes from one page to the next, nothing can run in it.
      const answer = await look().catch(() => null);
      if (answer) return answer;
      await wait(POLL_MS);
    }
    return null;
  };
  const photoOtherThan = last =>
    until(async () => {
      const seen = await run(lookAtViewer);
      const id = seen?.src && isFacebookFile(seen.src) ? photoId(seen.address) : null;
      // The address changes before the picture does: wait until both are new.
      return id && id !== last?.id && seen.src !== last?.src ? { id, ...seen } : null;
    });

  const items = new Map();
  let isComplete = false;
  let last = null;
  try {
    if (!target.id) {
      const link = await until(() => run(findPhotoLink, target.set ?? null));
      if (link) await api.tabs.update(tab.id, { url: link });
    }
    for (;;) {
      const photo = await photoOtherThan(last);
      if (!photo) break;
      // Back at a photo already seen: the post's viewer goes round in a circle.
      if (items.has(photo.id)) {
        isComplete = true;
        break;
      }
      items.set(photo.id, { id: photo.id, type: 'photo', src: photo.src, width: photo.width, height: photo.height, thumb: photo.src, alt: photo.alt, owner: '' });
      onProgress({ found: items.size, ready: items.size, expected: null });
      last = photo;
      // A photo outside a post's own set: "next" would lead into the whole album.
      if (target.kind !== 'album' && !isPostSet(new URL(photo.address).searchParams.get('set'))) {
        isComplete = true;
        break;
      }
      if (items.size >= max || signal?.aborted || !(await run(pressNext).catch(() => false))) break;
    }
  } finally {
    await api.tabs.remove(tab.id).catch(() => {});
    if (home) await api.tabs.update(home.id, { active: true }).catch(() => {});
  }
  const reason = isComplete ? 'complete' : signal?.aborted ? 'stopped' : items.size >= max ? 'limit' : 'unconfirmed';
  return { items: [...items.values()], complete: isComplete, reason, missing: 0 };
}
