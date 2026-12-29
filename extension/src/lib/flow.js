// flow.js: from a Facebook link to the photos and videos behind it.

import { FacebookProblem, collectSet } from './collect.js';
import { fullSize, hasFile, mergeItem, parseListing, parsePost, parseVideo, parseViewer, photoOrigin } from './facebook.js';
import { isPostSet, parseLink, photoPageUrl, postPageUrl, setPageUrl, videoPageUrl } from './links.js';

/**
 * Now and then Facebook sends a page without the content it is about (3 of 8
 * visits to one post, December 2026); one of the next visits has it.
 */
const HOLLOW_RETRIES = 4;
const HOLLOW_MS = 600;

/**
 * Opens what a Facebook link points to. `reader.page(url)` fetches and reads a
 * page, `reader.hasPicture(url)` asks whether a picture's file is there.
 *
 * Resolves with one of
 *   { kind: 'gallery', source, items, expected, complete, reason, missing, album, isAlbum }
 *   { kind: 'video', item, url, source }   the link holds one video and nothing else
 * and rejects with a FacebookProblem when there is nothing to show.
 *
 * `album` offers the rest of the album a single photo sits in: { set, id, extra }.
 */
export async function openFacebook(target, reader, options = {}) {
  return new Opener(reader, options).open(target);
}

const wait = (ms, signal) =>
  new Promise(resolve => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });

/** Facebook is asked at the pace of someone paging quickly; slower in long albums. */
function pacer(signal, scale) {
  let pages = 0;
  return async attempt => {
    pages += 1;
    const base = attempt ? 1500 * attempt : pages > 150 ? 700 : 250;
    await wait((base + Math.random() * base * 0.4) * scale, signal);
  };
}

/** Signed out, "not available" usually means "not to strangers": signing in to Facebook may help. */
function problemOf(page) {
  if (page.problem === 'login' || page.problem === 'checkpoint') return new FacebookProblem(page.problem);
  if (page.signedIn === false) return new FacebookProblem('login');
  return new FacebookProblem(page.problem ?? 'nodata');
}

const landing = page => {
  const link = parseLink(page.redirect ?? page.url);
  return link.ok && link.platform === 'facebook' ? link.target : null;
};

/** The link led to a photo, a video or a list instead of a post. */
const isElsewhere = page => {
  const next = landing(page);
  return Boolean(next) && next.kind !== 'post' && next.kind !== 'share';
};

/** The post a page is about, not the first one of a profile or a feed. */
const postOn = (page, ids) => {
  const post = parsePost(page, ids);
  return post && (post.isAsked || !page.isList) ? post : null;
};

const sourceOf = post => ({ id: post.id, url: post.url, author: post.author, time: post.time, text: post.text, title: '' });

const single = (source, item, album = null) =>
  ({ kind: 'gallery', source, items: [item], expected: 1, complete: true, reason: 'complete', missing: 0, album });

class Opener {
  constructor(reader, { signal, onProgress = () => {}, paceScale = 1 }) {
    this.reader = reader;
    this.signal = signal;
    this.onProgress = onProgress;
    this.paceScale = paceScale;
    this.hops = 0;
  }

  /**
   * Opens and reads one page. `found` says whether it has what we came for: a
   * page that has not, and gives no reason, is opened again.
   */
  async page(url, found = null, retries = HOLLOW_RETRIES) {
    for (let visit = 1; ; visit += 1) {
      const page = await this.reader.page(url, { signal: this.signal });
      if (!found || page.redirect || page.problem || found(page)) return page;
      if (visit > (page.isRefused || !page.route ? 1 : retries)) return page;
      await wait(HOLLOW_MS * visit * this.paceScale, this.signal);
    }
  }

  /** A post's page. Without `ids`, of whatever post the address leads to. */
  postPage(url, ids = null) {
    return this.page(url, page => isElsewhere(page) || Boolean(postOn(page, ids ?? landing(page)?.ids)));
  }

  photoPage(id, set, extra) {
    return this.page(photoPageUrl(id, set, extra), page => Boolean(parseViewer(page, id) ?? parseVideo(page, id)), 1);
  }

  /**
   * The same items with their full-size files, where a small picture's address
   * leads to one. The first is checked, for the day Facebook changes how that
   * works: then every photo's own page is opened.
   */
  async withFiles(items) {
    const larger = new Map();
    for (const item of items) {
      const file = item.type === 'photo' && !hasFile(item) ? fullSize(item.thumb) : null;
      if (file) larger.set(item.id, { src: file.uri, width: file.width, height: file.height });
    }
    const [first] = larger.values();
    if (!first || !(await this.reader.hasPicture(first.src, { signal: this.signal }))) return items;
    return items.map(item => ({ ...item, ...larger.get(item.id) }));
  }

  open(target) {
    // Links that keep pointing to each other must end somewhere.
    if (++this.hops > 5) throw new FacebookProblem('nodata');
    switch (target.kind) {
      case 'share': return this.openShare(target);
      case 'post': return this.openPost(target);
      case 'set': return this.openSet(target);
      case 'photo': return this.openPhoto(target);
      case 'album': return this.openAlbum(target);
      case 'video': return this.openVideo(target);
      default: throw new FacebookProblem('unspecific');
    }
  }

  // ── One entry per kind of link ─────────────────────────────────────────────

  async openShare(target) {
    const page = await this.postPage(target.url);
    if (page.problem === 'hidden') throw problemOf(page);
    const next = landing(page);
    if (next?.kind === 'post' && page.data.length && !page.problem) return this.fromPostPage(page, next);
    if (next && next.kind !== 'share') return this.open(next);
    const post = postOn(page);
    if (post) return this.fromPost(post);
    throw problemOf(page);
  }

  async openPost(target) {
    return this.fromPostPage(await this.postPage(target.url, target.ids), target);
  }

  async fromPostPage(page, target) {
    const post = postOn(page, target.ids);
    if (post) return this.fromPost(post);
    // Some post addresses lead to the video, photo or album itself.
    const next = landing(page);
    if (next && ['video', 'photo', 'set', 'album'].includes(next.kind) && !page.problem) return this.open(next);
    throw problemOf(page);
  }

  /** `known`: an item read on the way here, with its file. */
  async fromPost(post, { known = null, extra = {} } = {}) {
    const seeds = post.items.map(item => (item.id === known?.id ? mergeItem(item, known) : item));
    if (!seeds.length) throw new FacebookProblem('empty');
    const source = sourceOf(post);

    if (post.count <= 1) {
      const [only] = await this.withFiles(seeds);
      const loaded = hasFile(only) ? only : mergeItem(only, (await this.load(only.id, only, { set: post.set, extra }))?.item);
      if (!hasFile(loaded)) throw new FacebookProblem('nodata');
      if (loaded.type === 'video') {
        const title = loaded.title || post.text;
        return { kind: 'video', item: { ...loaded, title, owner: post.author || loaded.owner }, url: loaded.page ?? videoPageUrl(loaded.id), source };
      }
      return single(source, loaded);
    }
    // Never an album: that would bring photos of other posts.
    const set = isPostSet(post.set) ? post.set : post.id && `pcb.${post.id}`;
    return this.collect({ set, seeds, expected: post.count, extra, source });
  }

  /** One photo by way of its post, for when its own page does not show it. */
  async fromOrigin(id, { postId, ownerId }) {
    const page = await this.postPage(postPageUrl(postId, ownerId), [postId]);
    const post = postOn(page, [postId]);
    if (!post) throw problemOf(page);
    let { items } = post;
    // Not among the first five, which are all a post page shows: ask for the list.
    if (!items.some(entry => entry.id === id)) items = parseListing(await this.page(setPageUrl(`pcb.${postId}`), parseListing))?.items ?? [];
    const item = (await this.withFiles(items)).find(entry => entry.id === id);
    if (item?.type === 'video') return this.open({ kind: 'video', id, url: item.page ?? videoPageUrl(id) });
    if (!hasFile(item)) throw new FacebookProblem('nodata');
    return single(sourceOf(post), item);
  }

  /** A photo of a post with several: the whole post is wanted. */
  async openSet({ set, id, extra }) {
    const setId = set.split('.')[1];
    let viewer = null;
    let known = null;
    if (id) {
      const page = await this.photoPage(id, set, extra);
      viewer = parseViewer(page, id);
      known = viewer?.item ?? null;
      const origin = known ? null : photoOrigin(page, id);
      if (!known && !origin && page.problem && page.problem !== 'hidden') throw problemOf(page);
      // The post's own page knows how many there are, who posted them and when.
      const asked = [viewer?.postId ?? origin?.postId ?? setId];
      const { target } = parseLink(viewer?.post ?? (origin && postPageUrl(origin.postId, origin.ownerId)));
      if (target?.kind === 'post') {
        const post = postOn(await this.postPage(target.url, asked), asked);
        const isSamePost = post && (post.set === set || post.id === setId || post.items.some(item => item.id === id));
        if (isSamePost && post.items.length) return this.fromPost({ ...post, set }, { known, extra });
      }
    }
    const source = { id: setId, url: known ? photoPageUrl(known.id, set, extra) : setPageUrl(set), author: known?.owner ?? '', time: viewer?.time ?? null, text: viewer?.text ?? '', title: '' };
    return this.collect({ set, seeds: known ? [known] : [], expected: null, extra, source });
  }

  async openPhoto({ set, id, extra }) {
    const page = await this.photoPage(id, set, extra);
    const viewer = parseViewer(page, id);
    if (!viewer?.item) {
      const video = parseVideo(page, id);
      if (video) return { kind: 'video', item: video, url: video.page ?? videoPageUrl(video.id), source: null };
      const next = landing(page);
      if (next?.kind === 'video' && !page.problem) return this.open(next);
      const origin = photoOrigin(page, id);
      if (origin) return this.fromOrigin(id, origin);
      throw problemOf(page);
    }
    const { item } = viewer;
    if (item.type === 'video') return this.open({ kind: 'video', id: item.id, url: videoPageUrl(item.id) });
    if (!hasFile(item)) throw new FacebookProblem('nodata');
    const albumSet = set ?? page.set;
    const source = { id: viewer.postId ?? item.id, url: photoPageUrl(item.id, albumSet, extra), author: item.owner, time: viewer.time, text: viewer.text, title: '' };
    const album = albumSet && !isPostSet(albumSet) ? { set: albumSet, id: item.id, extra, known: item } : null;
    return single(source, item, album);
  }

  /** `id` and `known`: a photo of the album already at hand; an album that lists nothing starts there. */
  async openAlbum({ set, id = null, extra = {}, known = null }) {
    const source = { id: set.split('.')[1], url: setPageUrl(set), author: known?.owner ?? '', time: null, text: '', title: '' };
    const seeds = known ? [known] : id ? [{ id, type: 'photo' }] : [];
    return this.collect({ set, seeds, expected: null, extra, source, isAlbum: true });
  }

  async openVideo({ url, id }) {
    let page = await this.page(url);
    if (page.redirect) page = await this.page(page.redirect);
    const next = landing(page);
    const wanted = id ?? (next?.kind === 'video' ? next.id : null);
    // A short link can also turn out to be a post or a photo.
    if (!wanted && next && ['post', 'photo', 'set'].includes(next.kind) && !page.problem) {
      return next.kind === 'post' && postOn(page, next.ids) ? this.fromPostPage(page, next) : this.open(next);
    }
    let video = parseVideo(page, wanted);
    if (!video && wanted && !page.problem) {
      page = await this.page(videoPageUrl(wanted));
      video = parseVideo(page, wanted);
    }
    if (!video) throw problemOf(page);
    return { kind: 'video', item: video, url: video.page ?? videoPageUrl(video.id), source: null };
  }

  // ── Collecting a set ───────────────────────────────────────────────────────

  async collect({ set, seeds, expected, extra, source, isAlbum = false }) {
    let known = seeds;
    let total = expected;
    /** What an album says of itself, which can include photos not everyone is shown: good enough for the progress. */
    let estimate = 0;
    if (set && (expected === null || known.length < expected)) {
      // With some photos at hand there is a way on without the listing.
      const page = await this.page(setPageUrl(set), parseListing, seeds.length ? 1 : HOLLOW_RETRIES);
      const listing = parseListing(page);
      if (listing) {
        if (isAlbum) {
          source.title = listing.title;
          source.author ||= listing.author;
        }
        estimate = listing.count ?? 0;
        const byId = new Map(seeds.map(item => [item.id, item]));
        const listed = new Set(listing.items.map(item => item.id));
        const items = listing.items.map(item => mergeItem(byId.get(item.id), item));
        // In an album the photo at hand can be anywhere: kept, it would leave a
        // hole between itself and the first ones when the user stops early.
        known = await this.withFiles(isAlbum ? items : [...items, ...seeds.filter(item => !listed.has(item.id))]);
        if (expected === null && !listing.more) total = known.length;
      } else if (!known.length) {
        throw problemOf(page);
      }
    }
    const result = await collectSet({
      seeds: known,
      expected: total,
      signal: this.signal,
      pause: pacer(this.signal, this.paceScale),
      onProgress: progress => this.onProgress({ ...progress, expected: progress.expected ?? (estimate ? Math.max(estimate, progress.found) : null) }),
      load: (id, item, needsNeighbours) => this.load(id, item, { set, extra, needsNeighbours, source }),
    });
    if (!result.items.length) {
      throw new FacebookProblem(['complete', 'missing', 'unconfirmed'].includes(result.reason) ? 'nodata' : result.reason);
    }
    return { kind: 'gallery', source, ...result, expected: total, album: null, isAlbum };
  }

  /** One item's file, and what sits before and after it in the set. */
  async load(id, item, { set, extra = {}, needsNeighbours = false, source = null }) {
    let found = null;
    let next;
    let prev;
    if (item?.type !== 'video' || needsNeighbours) {
      const page = await this.page(photoPageUrl(id, set, extra));
      const viewer = parseViewer(page, id);
      if (viewer) {
        ({ item: found, next, prev } = viewer);
        if (source) {
          source.time ??= viewer.time;
          source.author ||= viewer.item?.owner ?? '';
        }
      } else if (page.problem === 'login' || page.problem === 'checkpoint') {
        throw problemOf(page);
      }
    }
    const known = mergeItem(item, found);
    // A video, or something known only by its number: its own page has the files.
    if (!hasFile(known) && (known?.type === 'video' || (!found && !item?.thumb))) {
      const page = await this.page(videoPageUrl(id));
      found = mergeItem(found, parseVideo(page, id));
    }
    // A video without a photo page says nothing of its neighbours, but is complete itself.
    if (!found && item?.type === 'video' && hasFile(item)) found = item;
    return found ? { item: found, next, prev } : null;
  }
}
