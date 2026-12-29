// facebook.js: reads the data Facebook puts inside its own pages.
//
// Every page carries its content as JSON in <script type="application/json">
// blocks. Reading that instead of the visible page needs no clicking, works in
// every language, and gives the full-size files. Pure functions, no browser APIs.

const SCRIPT = /<script\b[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/gi;

/** Every object inside a value, in document order. */
export function* objects(root) {
  const stack = [root];
  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== 'object') continue;
    if (!Array.isArray(value)) yield value;
    const children = Object.values(value);
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
  }
}

const list = value => (Array.isArray(value) ? value : []);

function decodeEntities(text) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    if (name) return named[name.toLowerCase()] ?? all;
    const code = parseInt(hex ?? dec, hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

/** Where a page's own subject arrives, by kind of page. */
const SUBJECTS = ['node_v2', 'node', 'currMedia', 'album', 'mediaset'];
/** Pages full of posts, none of which is what the page is about. */
const LISTS = /Home|Profile|Feed|Discussion/;

/**
 * Takes a Facebook page apart.
 * `problem`: 'login' or 'checkpoint' (sent there instead), 'hidden' (this content
 * is gone, or not shown to this visitor) or null. `signedIn` is null when unknown.
 * `isRefused`: the page is there, but Facebook's answer to what it is about is "nothing".
 */
export function readPage(html, url = '', status = 200) {
  const data = [];
  for (const [, text] of html.matchAll(SCRIPT)) {
    if (!text.includes('"data"')) continue;
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      continue;
    }
    for (const object of objects(json)) {
      if (object.result?.data && typeof object.result.data === 'object') data.push(object.result.data);
    }
  }
  const find = pattern => pattern.exec(html)?.[1] ?? null;
  const userId = find(/"USER_ID":"(\d+)"/);
  const signedIn = userId === null ? null : userId !== '0';
  const route = find(/"canonicalRouteName":"([^"]+)"/) ?? '';

  let path = '';
  try {
    path = new URL(url).pathname;
  } catch {
    // Not a full address (tests): no redirect to look at.
  }
  let problem = null;
  if (/^\/login\b/.test(path)) problem = 'login';
  else if (/^\/checkpoint\b/.test(path)) problem = 'checkpoint';
  else if (/\bCometErrorRoute$/.test(route)) problem = 'hidden';

  const answers = data.flatMap(entry => SUBJECTS.filter(key => key in entry).map(key => entry[key]));
  return {
    url,
    status,
    data,
    signedIn,
    problem,
    route,
    isRefused: answers.length > 0 && answers.every(answer => answer === null),
    isList: LISTS.test(route) && !/SinglePost|Permalink/.test(route),
    title: decodeEntities(find(/<title[^>]*>([^<]*)<\/title>/i) ?? '').trim(),
    set: find(/"mediasetToken":"([^"]+)"/),
    redirect: data.length ? null : scriptRedirect(html, url),
  };
}

/** Some short links answer with a tiny page whose script goes to the real address. */
function scriptRedirect(html, base) {
  if (html.length > 60_000) return null;
  const match = /location\.(?:replace\(|href\s*=\s*|assign\()\s*("(?:[^"\\]|\\.)+")/.exec(html);
  if (!match) return null;
  try {
    return new URL(JSON.parse(match[1].replace(/\\x([0-9a-f]{2})/gi, '\\u00$1')), base).href;
  } catch {
    return null;
  }
}

// ── Media ────────────────────────────────────────────────────────────────────

/** Files may only come from Facebook's own file servers. */
export function isFacebookFile(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /(^|\.)fbcdn\.net$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function picture(value) {
  const uri = typeof value === 'string' ? value : value?.uri;
  return isFacebookFile(uri) ? { uri, width: value.width || null, height: value.height || null } : null;
}

/** How a whole picture is converted. (The viewer's own files say "cp6" too.) Anything more cuts or blurs it. */
const WHOLE = /^(?:cp\d+_)?dst-[a-z]+(?:_tt\d+)?$/;

/**
 * The full-size file behind a smaller picture: { uri, width, height }, or null.
 *
 * A picture's address names the largest size there is (cstp=mx2048x1365) and the
 * one that is wanted (ctp=s960x960), and Facebook's file server gives any size up
 * to the largest: byte for byte the file its photo viewer shows (December 2026).
 * Null when the address says nothing about this, or belongs to a cut picture.
 */
export function fullSize(uri) {
  if (!isFacebookFile(uri)) return null;
  const query = new URL(uri).searchParams;
  const largest = /^mx(\d{2,5})x(\d{2,5})$/.exec(query.get('cstp') ?? '');
  if (!largest || !query.get('ctp') || !WHOLE.test(query.get('stp') ?? '')) return null;
  const [width, height] = [Number(largest[1]), Number(largest[2])];
  return { uri: uri.replace(/([?&])ctp=[^&]*/g, `$1ctp=s${width}x${height}`), width, height };
}

/** The MP4 files of a video: { hd, sd }, each a link or null. */
export function videoFiles(node) {
  const legacy = node.videoDeliveryLegacyFields ?? {};
  const pick = keys => {
    for (const source of [legacy, node]) for (const key of keys) if (isFacebookFile(source[key])) return source[key];
    return null;
  };
  let hd = pick(['browser_native_hd_url', 'playable_url_quality_hd']);
  let sd = pick(['browser_native_sd_url', 'playable_url']);
  const newer = node.videoDeliveryResponseFragment?.videoDeliveryResponseResult?.progressive_urls;
  for (const file of list(newer)) {
    if (!isFacebookFile(file?.progressive_url)) continue;
    if (/^hd$/i.test(file.metadata?.quality ?? '')) hd ??= file.progressive_url;
    else sd ??= file.progressive_url;
  }
  return { hd, sd };
}

/**
 * One photo or video as the rest of the extension uses it, or null for
 * anything else (link previews, for example).
 *   { id, type, src, width, height, thumb, alt, hd, sd, duration, page, owner }
 * `src` is a photo's full-size file, null while only a smaller one is known.
 */
export function toItem(node, { viewer = false } = {}) {
  if (!node || typeof node !== 'object' || !/^\d+$/.test(String(node.id ?? ''))) return null;
  const kind = node.__typename ?? node.__isMedia;
  const files = videoFiles(node);
  const isVideo = kind === 'Video' || Boolean(files.hd || files.sd);
  if (!isVideo && kind !== 'Photo') return null;

  const image = picture(node.image);
  const large = picture(node.viewer_image) ?? (viewer ? image : null);
  const base = { id: String(node.id), alt: node.accessibility_caption ?? '', owner: node.owner?.name ?? '' };

  if (!isVideo) {
    const small = image ?? picture(node.photo_image) ?? large;
    return {
      ...base,
      type: 'photo',
      src: large?.uri ?? null,
      width: large?.width ?? node.viewer_image?.width ?? null,
      height: large?.height ?? node.viewer_image?.height ?? null,
      thumb: small?.uri ?? null,
    };
  }
  const milliseconds = node.playable_duration_in_ms;
  const page = node.permalink_url ?? node.url;
  return {
    ...base,
    type: 'video',
    ...files,
    width: node.width ?? node.original_width ?? null,
    height: node.height ?? node.original_height ?? null,
    duration: milliseconds ? milliseconds / 1000 : node.length_in_second ?? null,
    thumb: (picture(node.preferred_thumbnail?.image) ?? picture(node.thumbnailImage) ?? picture(node.first_frame_thumbnail) ?? image)?.uri ?? null,
    page: typeof page === 'string' && /^https:\/\/[\w.-]*facebook\.com\//i.test(page) ? page : null,
  };
}

/** Two readings of the same media in one: what the first lacks comes from the second. */
export function mergeItem(first, second) {
  if (!first) return second;
  if (!second) return first;
  const merged = { ...second };
  for (const [key, value] of Object.entries(first)) if (value !== null && value !== undefined && value !== '') merged[key] = value;
  // A size belongs to its file.
  if (!first.src && second.src) Object.assign(merged, { width: second.width, height: second.height });
  return merged;
}

/** True when the file to save is known. */
export const hasFile = item => Boolean(item && (item.type === 'video' ? item.hd || item.sd : item.src));

// ── Posts ────────────────────────────────────────────────────────────────────

const isStory = node => Boolean(node && typeof node === 'object' && (node.__typename === 'Story' || node.comet_sections) && !Array.isArray(node));

/** What was written with a post. */
const storyText = story => {
  const content = story?.comet_sections?.content?.story;
  const own = source => source?.message?.text || source?.comet_sections?.message?.story?.message?.text;
  return own(story) || own(content) || '';
};

/** Everything one list of attachments holds, in the order shown. */
function readAttachments(attachments, found = { items: new Map(), set: null, count: 0 }, depth = 0) {
  const put = node => {
    const item = toItem(node);
    if (item) found.items.set(item.id, mergeItem(found.items.get(item.id), item));
  };
  for (const attachment of list(attachments)) {
    if (!attachment) continue;
    const memory = attachment.throwbackStyles?.attachment_target_renderer?.attachment?.target?.attachments;
    if (memory && depth < 2) readAttachments(memory, found, depth + 1);
    for (const block of [attachment.styles?.attachment, attachment.style_type_renderer?.attachment, attachment]) {
      if (!block) continue;
      found.set ??= block.mediaset_token ?? null;
      const groups = Object.entries(block).filter(([key, value]) => key.endsWith('subattachments') && Array.isArray(value?.nodes));
      // `all_subattachments` first: the others are layouts showing only some of them.
      groups.sort(([a], [b]) => Number(b === 'all_subattachments') - Number(a === 'all_subattachments'));
      for (const [, group] of groups) {
        found.count = Math.max(found.count, group.count ?? 0);
        for (const node of group.nodes) put(node?.media);
      }
      put(block.media);
    }
  }
  return found;
}

/**
 * The post a permalink page is about, or null. The page also lists other
 * recent posts of the same author; those sit elsewhere and are not used.
 * `isAsked`: it is the post with one of these ids, not merely the first here.
 */
export function parsePost(page, ids = []) {
  const stories = page.data
    .flatMap(data => [data.node_v2, data.node, ...list(data.nodes)])
    .filter(isStory);
  if (!stories.length) return null;
  const isAsked = story => ids.some(id => story.post_id === id || String(story.permalink_url ?? '').includes(id));
  const story = stories.find(isAsked) ?? stories[0];
  // A "pfbid" is a changing name for a post: the page can use another one than
  // the link did. Then the page's own subject is the post.
  const subject = page.data.map(data => data.node_v2).find(isStory);
  const isRenamed = story === subject && ids.some(id => /^pfbid/i.test(id));
  const content = story.comet_sections?.content?.story;

  let shared = false;
  let found = readAttachments([...list(story.attachments), ...list(content?.attachments)]);
  if (!found.items.size) {
    // Reels keep their files deeper inside the attachment.
    for (const root of [story.attachments, content?.attachments]) {
      for (const node of objects(root ?? [])) {
        const files = videoFiles(node);
        if (!files.hd && !files.sd) continue;
        const item = toItem({ ...node, __typename: 'Video', id: node.id ?? node.videoDeliveryLegacyFields?.id });
        if (item) found.items.set(item.id, mergeItem(found.items.get(item.id), item));
      }
    }
  }
  if (!found.items.size) {
    // Nothing of its own: a shared post, whose media sit in the original.
    for (const node of objects([story.attached_story, content])) {
      const original = node === story.attached_story ? node : node.attached_story;
      if (!original?.attachments && !original?.comet_sections) continue;
      const inside = readAttachments([...list(original.attachments), ...list(original.comet_sections?.content?.story?.attachments)]);
      if (inside.items.size) {
        found = inside;
        shared = true;
        break;
      }
    }
  }

  const items = [...found.items.values()];
  return {
    id: story.post_id ? String(story.post_id) : null,
    url: typeof story.permalink_url === 'string' ? story.permalink_url : page.url,
    author: list(story.actors)[0]?.name ?? '',
    time: story.creation_time ?? null,
    text: storyText(story),
    set: found.set,
    count: Math.max(found.count, items.length),
    items,
    shared,
    isAsked: isAsked(story) || isRenamed,
  };
}

// ── The photo viewer ─────────────────────────────────────────────────────────

const edgeId = connection => list(connection?.edges)[0]?.node?.id ?? null;

/**
 * One photo's own page: { item, next, prev, post, postId, time, text } or null.
 *
 * `next` and `prev` stay inside the set the page was opened with: null at its
 * end, undefined when the page does not say. The photo's `default_mediaset`
 * also has them, but for its *album*: following those leads out of the post.
 */
export function parseViewer(page, id) {
  let current = null;
  let set = null;
  let next;
  let prev;
  for (const data of page.data) {
    const media = data.currMedia ?? list(data.mediaset?.currMedia?.edges)[0]?.node;
    if (media && !current && (!id || !/^\d+$/.test(id) || String(media.id) === String(id))) {
      current = media;
      set = data.mediaset;
    }
    if (data.nextMediaAfterNodeId !== undefined) next = data.nextMediaAfterNodeId?.id ?? null;
    if (data.prevMediaBeforeNodeId !== undefined) prev = data.prevMediaBeforeNodeId?.id ?? null;
  }
  if (!current) return null;
  if (!next && set?.nextMedia) next = edgeId(set.nextMedia);
  if (!prev && set?.prevMedia) prev = edgeId(set.prevMedia);

  let item = toItem(current, { viewer: true });
  if (item?.type === 'video' && !hasFile(item)) item = mergeItem(item, parseVideo(page, item.id));
  const story = current.container_story ?? current.creation_story;
  // The caption and the owner's name come in a block of their own.
  const about = page.data.find(data => data.__isMedia && String(data.id) === String(current.id));
  if (item) item.owner ||= about?.owner?.name ?? list(story?.actors)[0]?.name ?? '';
  return {
    item,
    next,
    prev,
    time: current.created_time ?? null,
    text: about?.message?.text ?? '',
    post: typeof story?.url === 'string' ? story.url : null,
    postId: story?.post_id ? String(story.post_id) : null,
  };
}

/**
 * { postId, ownerId } of a photo whose page came without the photo, or null.
 * For some photos Facebook leaves the viewer out of the page every time, while
 * the post they belong to opens normally.
 */
export function photoOrigin(page, id) {
  for (const data of page.data) {
    if (String(data.id ?? '') !== String(id)) continue;
    const postId = data.container_story?.post_id;
    const ownerId = data.owner?.id;
    if (postId && ownerId) return { postId: String(postId), ownerId: String(ownerId) };
  }
  return null;
}

/**
 * A page listing a set: { title, author, count, items, more } or null. Its
 * photos are small, and `more` means it lists only the first ones. `count` is
 * how many Facebook says there are; in an album that can include photos this
 * visitor is not shown.
 */
export function parseListing(page) {
  let found = null;
  let title = '';
  let author = '';
  let count = null;
  for (const data of page.data) {
    for (const node of objects(data)) {
      // A post's set lists `media`, an album `grid_media`; an album's name,
      // owner and size come in a block of their own.
      for (const connection of [node.media, node.grid_media]) {
        if (found) break;
        const items = list(connection?.edges).map(edge => toItem(edge?.node)).filter(Boolean);
        if (!items.length) continue;
        found = { items, more: connection.page_info?.has_next_page === true };
        title ||= node.title?.text ?? '';
      }
      if (!node.__isMediaSet) continue;
      title ||= node.title?.text ?? '';
      author ||= list(node.contributors)[0]?.name ?? '';
      count ??= node.media?.count ?? null;
    }
  }
  return found && { title, author, count, ...found };
}

// ── Videos ───────────────────────────────────────────────────────────────────

/**
 * The video a page is about, with its files, or null. Video pages also carry
 * the next suggested ones, so the wanted id decides; without an id it is the first.
 */
export function parseVideo(page, id = null) {
  const found = new Map();
  for (const data of page.data) {
    for (const node of objects(data)) {
      const files = videoFiles(node);
      if (!files.hd && !files.sd) continue;
      const item = toItem({ ...node, __typename: 'Video', id: node.id ?? node.videoDeliveryLegacyFields?.id });
      if (item) found.set(item.id, mergeItem(found.get(item.id), item));
    }
  }
  const item = id ? found.get(String(id)) : found.values().next().value;
  if (!item) return null;

  const isItem = node => String(node.id ?? '') === item.id;
  let title = '';
  let around = '';
  let owner = item.owner;
  for (const data of page.data) {
    for (const node of objects(data)) {
      if (isItem(node)) {
        title ||= storyText(node.creation_story) || storyText(node.story) || node.title?.text || '';
        owner ||= node.owner?.name ?? node.creation_story?.short_form_video_context?.video_owner?.name ?? '';
      } else if (!title && isStory(node) && storyText(node) && [...objects([node.attachments, node.comet_sections])].some(isItem)) {
        // The post it is in. (Of posts inside posts, the innermost comes last.)
        around = storyText(node);
      }
    }
  }
  return { ...item, owner, title: title || around || pageTitle(page.title, owner) };
}

/** "Clip name | Owner | Facebook" → "Clip name". */
function pageTitle(title, owner) {
  const parts = title.split('|').map(part => part.trim()).filter(part => part && part !== 'Facebook' && part !== owner);
  return parts.join(' | ');
}
