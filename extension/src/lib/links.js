// links.js: what a pasted link points to.
// Pure functions without browser APIs, so the tests can run them in Node.

const DOMAINS = {
  youtube: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'],
  facebook: ['facebook.com', 'fb.watch', 'fb.com'],
  instagram: ['instagram.com', 'instagr.am'],
};

export const PLATFORM_NAMES = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram' };

/** Sets that hold the media of one post. Every other set is an album or a whole timeline. */
const POST_SET = /^(?:pcb|gm|pob)\./;
const SET = /^[a-z]+\.[\w.-]+$/i;
const ID = /^(?:\d{3,}|pfbid\w+)$/i;

export const isPostSet = set => POST_SET.test(set ?? '');

/** The link inside pasted text ("Watch this! https://…"), without trailing punctuation. */
export function extractLink(text) {
  const trimmed = String(text ?? '').trim();
  const match = /https?:\/\/[^\s<>"']+/i.exec(trimmed);
  return match ? match[0].replace(/[),.;:!?।]+$/, '') : trimmed;
}

function toUrl(text) {
  const raw = extractLink(text);
  if (!raw || raw.length > 4096 || /\s/.test(raw)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`);
    return /^https?:$/.test(url.protocol) && url.hostname ? url : null;
  } catch {
    return null;
  }
}

/** 'youtube', 'facebook', 'instagram' or null. Any subdomain counts, as on the server. */
export function platformOf(url) {
  const host = url.hostname.replace(/\.+$/, '').toLowerCase();
  for (const [platform, domains] of Object.entries(DOMAINS)) {
    if (domains.some(domain => host === domain || host.endsWith(`.${domain}`))) return platform;
  }
  return null;
}

/** The real link behind a sign-in redirect, an outgoing-link page or an embed; null when there is none. */
function unwrap(url) {
  const path = url.pathname.toLowerCase();
  const inner =
    /^\/(?:login|checkpoint)\b/.test(path) ? url.searchParams.get('next')
    : /^\/(?:l\.php|flx\/warn)\b/.test(path) || /^l\.instagram\./i.test(url.hostname) ? url.searchParams.get('u')
    : path.startsWith('/plugins/') ? url.searchParams.get('href')
    : null;
  if (!inner) return null;
  try {
    return new URL(inner, url);
  } catch {
    return null;
  }
}

/**
 * Reads a pasted link.
 * { ok: true, platform, url, target } or { ok: false, reason: 'empty' | 'unsupported' }.
 */
export function parseLink(input) {
  if (!String(input ?? '').trim()) return { ok: false, reason: 'empty' };
  let url = toUrl(input);
  for (let depth = 0; url && depth < 3; depth += 1) {
    const inner = unwrap(url);
    if (!inner) break;
    url = inner;
  }
  const platform = url && /^https?:$/.test(url.protocol) ? platformOf(url) : null;
  if (!platform) return { ok: false, reason: 'unsupported' };
  const target = platform === 'facebook' ? facebookTarget(url) : { kind: 'server', specific: isSpecific(platform, url) };
  return { ok: true, platform, url: url.href, target };
}

/** True for a link to one video, false for a home page, channel or feed. */
function isSpecific(platform, url) {
  const path = url.pathname;
  if (platform === 'youtube') {
    if (/(^|\.)youtu\.be$/i.test(url.hostname)) return path.length > 1;
    return url.searchParams.has('v') || /^\/(?:shorts|live|embed|clip|v)\/[^/]+/i.test(path);
  }
  return /^\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/[\w-]+/i.test(path) || /^\/share\//i.test(path);
}

const facebookUrl = (path, params = {}) => {
  const url = new URL(path, 'https://www.facebook.com');
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
  return url.href;
};

/** The viewer page of one photo, inside the given set. */
export function photoPageUrl(id, set, extra = {}) {
  return facebookUrl('/photo/', { fbid: id, set, ...extra });
}

/** The page that lists a set's photos and videos. */
export function setPageUrl(set) {
  return facebookUrl('/media/set/', { set, type: '3' });
}

/** The page of one post, by its number and its author's. */
export function postPageUrl(id, author) {
  return facebookUrl('/permalink.php', { story_fbid: id, id: author });
}

/** The page of one video, whoever posted it. */
export function videoPageUrl(id) {
  return facebookUrl('/watch/', { v: id });
}

/**
 * What a Facebook link points to:
 *   post   { url, ids }            one post, with whatever it holds
 *   set    { set, id, extra }      a photo or video of a post with several
 *   photo  { id, set, extra }      one photo (its album or timeline is in `set`)
 *   album  { set }                 a whole album
 *   video  { url, id }             one video or reel (`id` is null for short links)
 *   share  { url }                 a short link that has to be opened to know
 *   other  { page }                a profile, feed, story…: nothing specific to save
 */
export function facebookTarget(url) {
  const query = url.searchParams;
  const path = url.pathname.split('/').filter(Boolean).map(part => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  const lower = path.map(part => part.toLowerCase());
  const first = lower[0] ?? '';
  const after = name => {
    const index = lower.indexOf(name);
    return index === -1 ? null : path.slice(index + 1);
  };
  const lastId = parts => parts.filter(part => ID.test(part)).at(-1) ?? null;
  const param = name => {
    const value = query.get(name);
    return value && ID.test(value) ? value : null;
  };
  const video = (id, readUrl) => ({ kind: 'video', id, url: readUrl });
  const media = (id, set) => {
    // `idorvanity` names the group a photo belongs to; its pages need it.
    const group = query.get('idorvanity');
    const extra = group ? { idorvanity: group } : {};
    return { kind: isPostSet(set) ? 'set' : 'photo', id, set: set || null, extra };
  };

  if (/(^|\.)fb\.watch$/i.test(url.hostname)) return path.length ? video(null, url.href) : { kind: 'other', page: 'home' };

  if (first === 'share') {
    const link = facebookUrl(url.pathname);
    if (path.length < 2) return { kind: 'other', page: 'home' };
    return path.length > 2 && (lower[1] === 'v' || lower[1] === 'r') ? video(null, link) : { kind: 'share', url: link };
  }

  if (first === 'media' && lower[1] === 'set') {
    const set = query.get('set');
    if (!set || !SET.test(set)) return { kind: 'other', page: 'album' };
    return isPostSet(set) ? { kind: 'set', id: null, set, extra: {} } : { kind: 'album', set };
  }

  if (first === 'photo' || first === 'photo.php') {
    if (param('v')) return video(param('v'), videoPageUrl(param('v')));
    const id = param('fbid') ?? lastId(path.slice(1));
    const set = query.get('set');
    return id ? media(id, set && SET.test(set) ? set : null) : { kind: 'other', page: 'photos' };
  }

  if (first === 'watch' || first === 'video.php') {
    return param('v') ? video(param('v'), videoPageUrl(param('v'))) : { kind: 'other', page: 'videos' };
  }

  if (first === 'permalink.php' || first === 'story.php') {
    const story = (query.get('story_fbid') ?? '').split(':')[0];
    if (!ID.test(story)) return { kind: 'other', page: 'post' };
    return { kind: 'post', ids: [story], url: postPageUrl(story, query.get('id')) };
  }

  if (first === 'stories') return { kind: 'other', page: 'story' };

  const reel = after('reel');
  if (reel && lastId(reel)) return video(lastId(reel), facebookUrl(`/reel/${lastId(reel)}/`));

  const post = after('posts') ?? after('permalink');
  if (post && lastId(post)) return { kind: 'post', ids: [lastId(post)], url: facebookUrl(`/${path.join('/')}`) };

  const videos = after('videos');
  if (videos && lastId(videos)) {
    const set = videos.find(part => POST_SET.test(part));
    return set ? media(lastId(videos), set) : video(lastId(videos), facebookUrl(`/${path.join('/')}/`));
  }

  const photos = after('photos');
  if (photos && lastId(photos)) return media(lastId(photos), photos.find(part => SET.test(part) && !ID.test(part)) ?? null);

  if (first === 'groups' && path[1]) {
    const linked = (query.get('multi_permalinks') ?? '').split(',')[0];
    if (ID.test(linked)) return { kind: 'post', ids: [linked], url: facebookUrl(`/groups/${path[1]}/posts/${linked}/`) };
    return { kind: 'other', page: 'group' };
  }

  return { kind: 'other', page: first ? 'profile' : 'home' };
}
