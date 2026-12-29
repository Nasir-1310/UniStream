// A small Facebook for the tests: pages in the shape the real site used in
// December 2026, with invented content. It also has the real site's traps:
// every photo's `default_mediaset` leads into the whole album, post pages list
// other recent posts and can arrive without the asked one, some photos have no
// viewer, and video pages carry the next suggested videos.

const SITE = 'https://www.facebook.com';
const FILES = 'https://scontent.test.fbcdn.net';

const embed = data => ({
  require: [['ScheduledServerJS', 'handle', null, [{ __bbox: { require: [['RelayPrefetchedStreamCache', 'next', [], ['adp_test', { __bbox: { complete: true, result: { data, extensions: {} } } }]]] } }]]],
});
const script = value => `<script type="application/json"  data-content-len="1" data-sjs>${JSON.stringify(value).replaceAll('<', '\\u003C')}</script>`;
const node = item => ({ __typename: item.type === 'video' ? 'Video' : 'Photo', __isMedia: 'Photo', id: item.id, is_playable: item.type === 'video', owner: { __typename: 'User', id: '100' } });
const edges = item => ({ edges: item ? [{ node: node(item) }] : [] });

/** A picture's address: the largest size there is, and the wanted one. */
export const photoFile = (id, size = null) => `${FILES}/v/t39/${id}_1_n.png?stp=dst-jpg_tt6&cstp=mx1080x1350&ctp=${size ? `s${size}x${size}` : 's1080x1350'}&oh=x&oe=y`;
export const videoFile = (id, quality) => `${FILES.replace('scontent', 'video')}/o1/v/${id}-${quality}.mp4?oh=x`;

const deliver = item => ({
  id: item.id,
  dash_manifest_xml_string: '<?xml version="1.0"?>',
  browser_native_sd_url: item.sd === false ? null : videoFile(item.id, 'sd'),
  browser_native_hd_url: item.hd === false ? null : videoFile(item.id, 'hd'),
});
const videoNode = (item, withFiles) => ({
  ...node(item),
  playable_duration_in_ms: (item.duration ?? 65) * 1000,
  width: 1080,
  height: 1920,
  permalink_url: `${SITE}/author/videos/${item.id}/`,
  preferred_thumbnail: { image: { uri: photoFile(item.id, 600) } },
  ...(withFiles ? { videoDeliveryLegacyFields: deliver(item) } : {}),
});

export class FakeFacebook {
  constructor() {
    this.posts = new Map();
    this.albums = new Map();
    this.media = new Map();
    this.shares = new Map();
    /** What was asked for: pages of Facebook, and pictures of its file server. */
    this.requests = [];
    this.pictures = [];
    this.signedIn = false;
    /** The next few post pages arrive without the post. */
    this.hollow = 0;
    /** After this many pages, answers like Facebook does when it wants a break. */
    this.blockAfter = Infinity;
    /** Photo ids that no longer open, and those whose page never shows them. */
    this.removed = new Set();
    this.withoutViewer = new Set();
    this.listings = true;
    /** The file server gives any size up to the largest. */
    this.enlarges = true;
  }

  hasPicture(url) {
    this.pictures.push(url);
    return this.enlarges;
  }

  /** media: how many photos, or a list of { type, hd, sd, inline }. */
  addPost({ id, media, author = 'Test Page', text = 'Hello', time = 1_798_380_026, album = '900', isPrivate = false, shared = null, viewerForVideos = true }) {
    const list = typeof media === 'number' ? Array.from({ length: media }, () => ({})) : media;
    const items = list.map((item, i) => ({ type: 'photo', width: 1080, height: 1350, ...item, id: item.id ?? `${id}${String(i + 1).padStart(3, '0')}`, post: id, album }));
    const post = { id, items, author, text, time, album, isPrivate, shared, viewerForVideos, token: `pcb.${id}`, url: `${SITE}/author/posts/pfbid0${id}` };
    this.posts.set(id, post);
    for (const item of items) {
      this.media.set(item.id, item);
      if (!this.albums.has(album)) this.albums.set(album, { title: 'Timeline photos', owner: author, items: [] });
      if (item.type === 'photo') this.albums.get(album).items.push(item);
    }
    return post;
  }

  story(post, { full = true } = {}) {
    if (post.shared) {
      return { __typename: 'Story', post_id: post.id, permalink_url: post.url, creation_time: post.time, actors: [{ name: post.author }], attachments: [], comet_sections: { content: { story: { message: { text: post.text }, attachments: [], attached_story: this.story(this.posts.get(post.shared)) } } } };
    }
    let styles = null;
    if (post.items.length > 1) {
      const nodes = post.items.slice(0, 5).map(item => ({
        deduplication_key: item.id,
        media: item.type === 'video'
          ? videoNode(item, item.inline !== false)
          : { ...node(item), image: { uri: photoFile(item.id, 590), width: 590, height: 393 }, viewer_image: { uri: photoFile(item.id), width: item.width, height: item.height }, accessibility_caption: `Photo ${item.id}` },
        url: `${SITE}/photo.php?fbid=${item.id}&set=a.${post.album}`,
      }));
      styles = { __typename: 'StoryAttachmentAlbumStyleRenderer', attachment: { mediaset_token: post.token, url: post.url, all_subattachments: { count: post.items.length, nodes } } };
    } else if (post.items.length === 1) {
      const [item] = post.items;
      const media = item.type === 'video'
        ? videoNode(item, item.inline !== false)
        : { ...node(item), viewer_image: { width: item.width, height: item.height }, photo_image: { uri: photoFile(item.id, 640), width: 590, height: 738 }, url: `${SITE}/photo/?fbid=${item.id}&set=a.${post.album}` };
      styles = { __typename: 'StoryAttachmentPhotoStyleRenderer', attachment: { media } };
    } else {
      styles = { __typename: 'StoryAttachmentShareMediumStyleRenderer', attachment: { media: { __typename: 'GenericAttachmentMedia', id: '55', image: { uri: photoFile('55', 500) } } } };
    }
    const attachments = [{ media: null, styles, all_subattachments: { nodes: [] } }];
    return {
      __typename: 'Story', post_id: post.id, permalink_url: post.url, creation_time: post.time, attachments,
      comet_sections: full ? { content: { story: { message: { text: post.text }, attachments } } } : {},
      actors: [{ __typename: 'User', name: post.author }],
    };
  }

  html(data, { route = 'comet.fbweb.CometSinglePostRoute', title = 'Facebook', token = null } = {}) {
    return `<!DOCTYPE html><html><head><title>${title}</title></head><body>
<script>requireLazy(["X"],function(){});</script>
${script({ require: [['CometRoute', 'x', [], [{ canonicalRouteName: route, expectedPreloaders: [{ variables: token ? { mediasetToken: token } : {} }], USER: { USER_ID: this.signedIn ? '77' : '0' } }]]] })}
${data.map(entry => script(embed(entry))).join('\n')}</body></html>`;
  }

  error() {
    return { status: 200, html: this.html([], { route: 'comet.fbweb.CometErrorRoute' }) };
  }

  /** Answers one address: { status, url, html }. */
  respond(address) {
    const url = new URL(address);
    this.requests.push(url.pathname + url.search);
    const answer = this.route(url);
    return { status: 200, url: url.href, ...answer };
  }

  route(url) {
    const query = url.searchParams;
    if (this.shares.has(url.pathname)) {
      const { to, byScript } = this.shares.get(url.pathname);
      if (byScript) return { html: `<html><body><script>window.location.replace("${to.replaceAll('/', '\\/')}");</script></body></html>` };
      return { url: to, ...this.route(new URL(to)) };
    }
    if (this.requests.length > this.blockAfter) return this.error();
    const path = url.pathname.split('/').filter(Boolean);

    if (path[0] === 'photo' || path[0] === 'photo.php') return this.viewer(query.get('fbid'), query.get('set'), url);
    if (path[0] === 'media') return this.listing(query.get('set'));
    const videoId = path[0] === 'watch' ? query.get('v') : path[0] === 'reel' ? path[1] : path[1] === 'videos' ? path.at(-1) : null;
    if (videoId) return this.video(videoId, path[0] === 'reel');
    if (path.length === 1 && path[0] !== 'permalink.php') {
      // A profile. Its timeline is full of posts, none of which was asked for.
      return { html: this.html([...this.posts.values()].filter(post => !post.shared && !post.isPrivate).map(post => ({ node: this.story(post) })), { route: 'comet.fbweb.CometProfilePlusLoggedOutRoute' }) };
    }
    const ref = path[0] === 'permalink.php' ? query.get('story_fbid') : path.at(-1);
    const post = [...this.posts.values()].find(entry => entry.id === ref || entry.url.endsWith(ref ?? '?'));
    if (!post || (post.isPrivate && !this.signedIn)) return this.error();
    if (this.hollow > 0) {
      this.hollow -= 1;
      return { html: this.html([{ login_data: {} }]) };
    }
    const others = [...this.posts.values()].filter(entry => entry !== post && !entry.isPrivate && !entry.shared);
    return {
      html: this.html([
        { profile_logged_out_permalink_cards: [{ recent_posts: others.map(entry => this.story(entry)) }] },
        { node_v2: this.story(post) },
      ], { title: `${post.author} - ${post.text}` }),
    };
  }

  viewer(id, set, url) {
    const item = this.media.get(id);
    const post = item && this.posts.get(item.post);
    if (!item || this.removed.has(id) || (post.isPrivate && !this.signedIn)) return { html: this.html([{ node: null }], { route: 'comet.fbweb.CometPhotoRoute', token: set }) };
    const token = set ?? `a.${item.album}`;
    const origin = { id, owner: { id: '100' }, container_story: { post_id: post.id } };
    if (this.withoutViewer.has(id)) return { html: this.html([{ login_data: {} }, origin], { route: 'comet.fbweb.CometPhotoRoute', token }) };
    const album = this.albums.get(item.album).items;
    const at = album.indexOf(item);
    const neighbours = { prevMedia: edges(album[at - 1]), nextMedia: edges(album[at + 1]) };
    if (item.type === 'video' && !post.viewerForVideos) return this.error();
    const isPost = /^(?:pcb|gm)\./.test(token);
    const inPost = isPost && [post.id, post.token.split('.')[1]].includes(token.split('.')[1]) ? post.items : null;
    const circle = (step, list) => list[(list.indexOf(item) + step + list.length) % list.length];
    const wraps = inPost ?? (token.startsWith('pb.') ? album : null);
    const current = {
      ...node(item),
      container_story: { post_id: post.id, url: post.url, actors: [{ __typename: 'User', name: post.author }] },
      created_time: post.time,
      image: { uri: photoFile(id), width: item.width, height: item.height },
      accessibility_caption: `Photo ${id}`,
      default_mediaset: { __typename: 'Album', ...neighbours, id: item.album },
      ...(item.type === 'video' ? videoNode(item, item.viewerFiles === true) : {}),
    };
    const pages = [
      { image: { width: 960, height: 960 }, ...origin },
      { __isMedia: 'Photo', id, message: { text: post.text }, owner: { __typename: 'User', name: post.author } },
      { currMedia: current, mediaset: wraps || isPost ? { __typename: 'MediaContainerMediaSet', id: 'x' } : { __typename: 'Album', ...neighbours, id: item.album } },
    ];
    if (wraps || isPost) {
      pages.push({ nextMediaAfterNodeId: wraps ? node(circle(1, wraps)) : null });
      pages.push({ prevMediaBeforeNodeId: wraps ? node(circle(-1, wraps)) : null });
    }
    if (!set) url.searchParams.set('set', token);
    return { url: url.href, html: this.html(pages, { route: 'comet.fbweb.CometPhotoRoute', token }) };
  }

  listing(set) {
    const [kind, id] = (set ?? '').split('.');
    const post = kind === 'a' || kind === 'pb' ? null : this.posts.get(id);
    const items = post ? post.items : this.albums.get(id)?.items;
    if (!items || !this.listings || (post?.isPrivate && !this.signedIn)) return { html: this.html([{ album: null }], { route: 'comet.fbweb.CometProfileLegacyAlbumViewRoute' }) };
    /** A post's set lists 24, an album eight. */
    const list = size => ({
      edges: items.slice(0, size).map(item => ({ node: { ...node(item), image: { uri: photoFile(item.id, 960), width: 720, height: 960 } } })),
      page_info: { has_next_page: items.length > size, end_cursor: 'x' },
    });
    const route = 'comet.fbweb.CometPhotoAlbumRoute';
    if (post) return { html: this.html([{ album: { __typename: 'Album', title: { text: `Photos from ${post.author}'s post` }, media: list(24), id: 'y' } }], { route }) };
    // An album says what it is in a block of its own.
    return {
      html: this.html([
        { album: { __typename: 'Album', grid_media: list(8), id: 'y' } },
        { album: { __isMediaSet: 'Album', title: { text: this.albums.get(id).title }, media: { count: items.length }, contributors: [{ __typename: 'User', name: this.albums.get(id).owner }] } },
      ], { route }),
    };
  }

  video(id, isReel) {
    const item = this.media.get(id);
    const post = item && this.posts.get(item.post);
    if (!item || item.type !== 'video' || (post.isPrivate && !this.signedIn)) return this.error();
    const other = videoNode({ id: '4040404040', type: 'video' }, true);
    const creation = { message: { text: post.text }, short_form_video_context: { video_owner: { name: post.author }, playback_video: videoNode(item, true) } };
    const video = isReel
      ? { id, creation_story: creation }
      : { id, story: { attachments: [{ media: { ...videoNode(item, true), owner: { name: post.author } } }] } };
    return {
      url: isReel ? `${SITE}/reel/${id}/` : `${SITE}/author/videos/${id}/`,
      html: this.html([{ video }, { viewer: { feed: { edges: [{ node: other }] } } }], { route: 'comet.fbweb.CometVideoRoute', title: isReel ? 'Facebook' : `Clip &amp; more | ${post.author} | Facebook` }),
    };
  }
}
