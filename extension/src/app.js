// app.js: the UniStream page: takes a link, finds out what is behind it, and
// shows the photos or the video.

import { CONFIG } from './config.js';
import { createApi } from './lib/api.js';
import { FacebookProblem } from './lib/collect.js';
import { openFacebook } from './lib/flow.js';
import { getLanguage, setLanguage, t } from './lib/i18n.js';
import { parseLink } from './lib/links.js';
import { createReader } from './lib/reader.js';
import { createSaver } from './lib/save.js';
import { walkViewer } from './lib/walk.js';
import { Account, accountButton } from './ui/account.js';
import { note, toast, translatePage } from './ui/dom.js';
import { GalleryView } from './ui/gallery.js';
import { icon } from './ui/icons.js';
import { LoadingView, ProblemView } from './ui/status.js';
import { VideoView } from './ui/video.js';

const api = globalThis.browser ?? globalThis.chrome;
const query = new URLSearchParams(location.search);
const byId = id => document.getElementById(id);
const input = byId('link');

const server = createApi();
const saver = createSaver(api);
const account = new Account({ api, server });
const reader = createReader({ api, tabId: Number(query.get('tab')) || null });

/** What fills the page: a view from ui/, or null for the start page. */
let view = null;
/** Stops the reading of Facebook that is going on. */
let reading = null;
/** The link on the page, from parseLink(). */
let current = null;
let isBusy = false;
/** The line under the link box, as a function so that it follows the language. */
let message = null;

// ── The page around the results ──────────────────────────────────────────────

function setTitle(text) {
  document.title = text ? `${text} · UniStream` : 'UniStream Downloader';
}

function setMessage(tone, key) {
  message = key ? () => note(tone, t(key)) : null;
  byId('link-message').replaceChildren(...(message ? [message()] : []));
  input.setAttribute('aria-invalid', String(tone === 'bad'));
}

function setBusy(busy) {
  isBusy = busy;
}

function show(next) {
  reading?.abort();
  reading = null;
  view?.destroy();
  view = next;
  setBusy(false);
  byId('result').replaceChildren(...(next ? [next.node] : []));
  document.body.classList.toggle('has-result', Boolean(next));
  if (!next) setTitle('');
}

/** Keeps the link in the address, so that a reload brings the same result. */
function setAddress(link) {
  history.replaceState(null, '', link ? `?${new URLSearchParams({ u: link })}` : location.pathname);
}

function goHome() {
  current = null;
  show(null);
  setAddress(null);
}

function renderAccount() {
  byId('account').replaceChildren(accountButton(account));
}

function useLanguage(next) {
  setLanguage(next);
  document.documentElement.lang = getLanguage();
  byId('language').lang = getLanguage() === 'bn' ? 'en' : 'bn';
  translatePage();
  renderAccount();
  if (message) byId('link-message').replaceChildren(message());
  view?.render();
}

// ── From a link to a result ──────────────────────────────────────────────────

const isSpecific = link => link.ok && (link.platform === 'facebook' ? link.target.kind !== 'other' : link.target.specific);

function open(link) {
  current = link;
  input.value = link.url;
  byId('clear').hidden = false;
  setMessage(null, null);
  setAddress(link.url);
  if (link.platform !== 'facebook') return showVideo(link);
  // The server takes most video links as they are; only what it cannot get is read here.
  if (link.target.kind === 'video' && CONFIG.facebookVideos === 'server') return showVideo(link);
  return readFacebook(link.target);
}

/** Reads what a Facebook link holds and shows it. `work` can be another way of reading it. */
async function readFacebook(target, work = null) {
  const controller = new AbortController();
  const { signal } = controller;
  const loading = new LoadingView({
    title: work ? 'readingPost' : { album: 'readingAlbum', video: 'readingVideo' }[target.kind] ?? 'readingPost',
    hint: work ? 'walking' : 'keepOpen',
    onStop: () => controller.abort(),
  });
  show(loading);
  reading = controller;
  const options = { signal, onProgress: progress => loading.update(progress) };
  try {
    const found = await (work ? work(options) : openFacebook(target, reader, options));
    if (view === loading) showFound(found);
  } catch (error) {
    if (view !== loading) return;
    if (signal.aborted) goHome();
    else if (!(error instanceof FacebookProblem)) throw error;
    // The server reads Facebook in its own way, so it may still know this video.
    else if (error.kind === 'nodata' && target.kind === 'video') showVideo(current);
    else showProblem(error, target);
  }
}

function showFound(found) {
  if (found.kind === 'video') return showVideo({ platform: 'facebook', url: found.url }, found.item);
  const gallery = new GalleryView({ api, saver, onBusy: setBusy, onAlbum: album => readFacebook({ kind: 'album', ...album }) }, found);
  show(gallery);
  return setTitle(gallery.title);
}

function showVideo(link, direct = null) {
  const target = current?.target;
  const next = new VideoView(
    {
      api,
      server,
      saver,
      account,
      onBusy: setBusy,
      onTitle: setTitle,
      onCancel: goHome,
      onGallery: showFound,
      onProblem: problem => showProblem(problem, target),
      readDirect: signal => openFacebook(target, reader, { signal }),
    },
    { link, direct, preferDirect: Boolean(direct) && CONFIG.facebookVideos === 'browser' },
  );
  show(next);
  next.start();
}

function showProblem({ kind }, target) {
  const canWalk = kind === 'nodata' && ['post', 'set', 'photo', 'album'].includes(target.kind);
  show(
    new ProblemView({
      kind,
      link: current.url,
      onRetry: () => readFacebook(target),
      onWalk: canWalk ? () => readFacebook(target, options => walkInTab(target, options)) : null,
    }),
  );
}

async function walkInTab(target, options) {
  const result = await walkViewer(target, { api, ...options });
  if (!result.items.length) throw new FacebookProblem(options.signal.aborted ? 'stopped' : 'nodata');
  const source = { id: result.items[0].id, url: current.url, author: '', time: null, text: '', title: '' };
  return { kind: 'gallery', source, ...result, expected: null, album: null, isAlbum: target.kind === 'album' };
}

// ── The link box ─────────────────────────────────────────────────────────────

function submit(text) {
  const link = parseLink(text);
  if (!link.ok) {
    setMessage('bad', link.reason === 'empty' ? 'linkEmpty' : 'linkUnsupported');
    return input.focus();
  }
  if (isBusy && !confirm(t('leaveWarning'))) return undefined;
  if (!isSpecific(link)) {
    goHome();
    return setMessage('info', link.target.page === 'story' ? 'pageStory' : 'openPostFirst');
  }
  return open(link);
}

byId('link-form').addEventListener('submit', event => {
  event.preventDefault();
  submit(input.value);
});

input.addEventListener('input', () => {
  byId('clear').hidden = !input.value;
  if (message) setMessage(null, null);
});

// A pasted link needs no second click.
input.addEventListener('paste', event => {
  const text = event.clipboardData?.getData('text') ?? '';
  const replacesAll = !input.value || input.selectionEnd - input.selectionStart === input.value.length;
  if (!replacesAll || !isSpecific(parseLink(text))) return;
  event.preventDefault();
  submit(text);
});

byId('clear').addEventListener('click', () => {
  if (isBusy && !confirm(t('leaveWarning'))) return;
  goHome();
  input.value = '';
  byId('clear').hidden = true;
  setMessage(null, null);
  input.focus();
});

if (navigator.clipboard?.readText) {
  byId('paste').addEventListener('click', async () => {
    let text;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      setMessage('info', 'clipboardBlocked');
      return input.focus();
    }
    if (!text.trim()) return setMessage('info', 'clipboardEmpty');
    input.value = text.trim();
    byId('clear').hidden = false;
    return submit(text);
  });
} else {
  byId('paste').hidden = true;
}

// ── Starting up ──────────────────────────────────────────────────────────────

byId('language').addEventListener('click', () => {
  const next = getLanguage() === 'bn' ? 'en' : 'bn';
  useLanguage(next);
  api.storage.local.set({ language: next });
});

account.addEventListener('change', () => {
  renderAccount();
  view?.accountChanged?.();
});

addEventListener('focus', () => account.refresh());

addEventListener('beforeunload', event => {
  if (isBusy) event.preventDefault();
});

addEventListener('unhandledrejection', () => toast(t('unexpected'), 'bad'));

/** The link this page was opened with: the right-clicked one, else the page it was on. */
function openFromAddress() {
  const links = ['u', 'p'].map(name => parseLink(query.get(name))).filter(link => link.ok);
  const link = links.find(isSpecific);
  if (link) return open(link);
  setAddress(null);
  if (links.length) setMessage('info', links[0].target.page === 'story' ? 'pageStory' : 'openPostFirst');
  return input.focus();
}

async function start() {
  // Only the extension's own pages may read what is stored here.
  api.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
  byId('website').href = CONFIG.site;
  byId('clear').append(icon('x'));
  byId('paste').prepend(icon('clipboard-paste'));
  byId('open').prepend(icon('search'));
  for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon));

  const { language } = await api.storage.local.get('language');
  await account.load();
  useLanguage(language);
  document.body.classList.remove('is-starting');
  account.refresh({ force: true });
  openFromAddress();
}

start();
