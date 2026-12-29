// The parts that use the browser itself: reading Facebook through tabs, and saving files.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { setLanguage } from '../src/lib/i18n.js';
import { createReader } from '../src/lib/reader.js';
import { createSaver, fetchFile } from '../src/lib/save.js';
import { Account } from '../src/ui/account.js';
import { formatBadges, formatName, plainTitle } from '../src/ui/video.js';
import { FakeFacebook } from './fake-facebook.mjs';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete globalThis.location;
});

// ── Reading ──────────────────────────────────────────────────────────────────

const facebook = new FakeFacebook();
const post = facebook.addPost({ id: '800001', media: 2 });
const secret = facebook.addPost({ id: '800002', media: 2, isPrivate: true });

/** A browser with these Facebook tabs; each sees Facebook signed in or out. */
function browserWith(tabs) {
  const log = [];
  const fetchAs = (who, signedIn) => async (address, options) => {
    log.push({ who, address, credentials: options.credentials });
    facebook.signedIn = signedIn;
    const { url, status, html } = facebook.respond(address.replace('web.facebook', 'www.facebook'));
    return { url, status, text: async () => html };
  };
  const api = {
    tabs: { get: async id => tabs.find(tab => tab.id === id) ?? Promise.reject(new Error('No tab')), query: async () => tabs },
    scripting: {
      async executeScript({ target, func, args }) {
        const tab = tabs.find(entry => entry.id === target.tabId);
        if (!tab) throw new Error('No tab with that id');
        const outside = globalThis.fetch;
        globalThis.fetch = fetchAs(`tab ${tab.id}`, tab.signedIn);
        globalThis.location = new URL(tab.url);
        try {
          return [{ result: await func(...args) }];
        } finally {
          globalThis.fetch = outside;
        }
      },
    },
  };
  globalThis.fetch = fetchAs('direct', false);
  return { api, log, tabs };
}
/** A browser without Facebook tabs, for what never asks for one. */
const browserWithout = { tabs: { query: async () => [] } };
const tab = (id, more = {}) => ({ id, url: 'https://www.facebook.com/', status: 'complete', lastAccessed: id, signedIn: true, ...more });

test('Facebook is read through the tab the user came from, else the one used last, else directly', async () => {
  const many = browserWith([tab(1), tab(2), tab(3, { discarded: true })]);
  await createReader({ api: many.api, tabId: 1 }).page(post.url);
  await createReader({ api: many.api }).page(post.url);
  const none = browserWith([]);
  const reader = createReader({ api: none.api });
  assert.equal((await reader.page(post.url)).data.length, 2);
  assert.equal(reader.way, 'direct');
  assert.deepEqual([...many.log, ...none.log].map(entry => [entry.who, entry.credentials]), [['tab 1', 'include'], ['tab 2', 'include'], ['direct', 'include']]);
});

test('A tab on web.facebook.com asks its own address', async () => {
  const { api, log } = browserWith([tab(1, { url: 'https://web.facebook.com/someone' })]);
  await createReader({ api }).page(post.url);
  assert.equal(new URL(log[0].address).host, 'web.facebook.com');
});

test('What one way cannot see is tried the other way, and what works is kept', async () => {
  const { api, log, tabs } = browserWith([tab(1)]);
  const reader = createReader({ api });
  assert.equal((await reader.page(secret.url)).problem, null, 'the tab is signed in');
  await reader.page(secret.url);
  assert.deepEqual(log.map(entry => entry.who), ['tab 1', 'tab 1']);
  tabs.length = 0; // closed
  assert.equal((await reader.page(post.url)).problem, null);
  assert.equal(reader.way, 'direct');

  const signedOut = browserWith([tab(1, { signedIn: false })]);
  const page = await createReader({ api: signedOut.api }).page(secret.url);
  assert.deepEqual([page.problem, signedOut.log.map(entry => entry.who)], ['hidden', ['tab 1', 'direct']]);
});

test('Being asked to slow down, being offline and stopping are told apart', async () => {
  const { api } = browserWith([]);
  globalThis.fetch = async url => ({ url, status: 429, text: async () => '' });
  await assert.rejects(createReader({ api }).page(post.url), { kind: 'blocked' });
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(createReader({ api }).page(post.url), { kind: 'offline' });
  await assert.rejects(createReader({ api }).page(post.url, { signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('Stop answers at once, also while a tab is still fetching', async () => {
  const api = {
    tabs: { get: async () => tab(1), query: async () => [tab(1)] },
    scripting: { executeScript: () => new Promise(done => { setTimeout(done, 1000, []); }) },
  };
  const stop = new AbortController();
  const reading = createReader({ api, tabId: 1 }).page(post.url, { signal: stop.signal });
  setTimeout(() => stop.abort(), 20);
  const started = Date.now();
  await assert.rejects(reading, { name: 'AbortError' });
  assert.ok(Date.now() - started < 500);
});

test('Whether a picture is there is asked without cookies, and only for its headers', async () => {
  const asked = [];
  const answers = [new Response(null, { headers: { 'content-type': 'image/jpeg' } }), new Response(null, { status: 403, headers: { 'content-type': 'image/jpeg' } }), new Response(null, { headers: { 'content-type': 'text/html' } }), null];
  globalThis.fetch = async (url, { method, credentials }) => {
    asked.push([url, method, credentials]);
    return answers.shift() ?? Promise.reject(new TypeError('Failed to fetch'));
  };
  const reader = createReader({ api: browserWithout });
  const found = [];
  for (let i = 0; i < 4; i += 1) found.push(await reader.hasPicture(`p${i}`));
  assert.deepEqual(found, [true, false, false, false]);
  assert.deepEqual(asked[0], ['p0', 'HEAD', 'omit']);
  await assert.rejects(reader.hasPicture('p', { signal: AbortSignal.abort() }), { name: 'AbortError' });
});

// ── The account ──────────────────────────────────────────────────────────────

test('Signing in, the count and signing out reach every open tab', async () => {
  const stored = {};
  const listeners = [];
  const tell = (key, newValue) => listeners.forEach(listener => listener({ [key]: { newValue } }, 'local'));
  const api = {
    storage: {
      onChanged: { addListener: listener => listeners.push(listener) },
      local: {
        get: async key => ({ [key]: stored[key] }),
        // Chrome gives stored objects back with their keys sorted.
        set: async values => { for (const [key, value] of Object.entries(values)) tell(key, (stored[key] = JSON.parse(JSON.stringify(value, value && Object.keys(flat(value)).sort())))); },
        remove: async key => { delete stored[key]; tell(key, undefined); },
      },
    },
  };
  const flat = value => (value && typeof value === 'object' ? Object.assign({ ...value }, ...Object.values(value).map(flat)) : {});
  const usage = used => ({ used, limit: 3, remaining: 3 - used, resets_at: new Date(Date.now() + 3_600_000).toISOString(), timezone: 'Asia/Dhaka' });
  let used = 0;
  const server = { login: async () => ({ token: 't1', user: { name: 'Rafi', usage: usage(used) } }), me: async () => ({ user: { name: 'Rafi', usage: usage(used) } }) };
  const [here, there] = [new Account({ api, server }), new Account({ api, server })];
  let changes = 0;
  there.addEventListener('change', () => { changes += 1; });
  const settle = () => new Promise(done => { setTimeout(done, 10); });

  await here.signIn('rafi@example.com', 'secret12');
  await settle();
  assert.deepEqual([there.signedIn, there.user.name, there.left, changes], [true, 'Rafi', 3, 1]);
  used = 2;
  await here.setUsage(usage(used));
  assert.deepEqual([here.left, there.left, there.isUsedUp, changes], [1, 1, false, 2], 'one change, not one for every save');
  await here.refresh({ force: true });
  assert.equal(changes, 2, 'the same count again is no change');
  await there.signOut();
  assert.deepEqual([here.signedIn, here.user, here.usage], [false, null, null]);
  for (const account of [here, there]) clearTimeout(account.resetTimer);
});

// ── Saving ───────────────────────────────────────────────────────────────────

/** A browser's downloads: `outcome(url, attempt)` gives 'complete' or the error of each. */
function downloadsThat(outcome) {
  const items = new Map();
  const listeners = new Set();
  const asked = [];
  const downloads = {
    async download({ url, filename }) {
      if (/[^\x20-\x7e]/.test(filename ?? '') && downloads.asciiOnly) throw new Error('Invalid filename');
      const attempt = asked.filter(entry => entry.url === url).length + 1;
      asked.push({ url, filename });
      const id = asked.length;
      const item = { id, state: 'in_progress', bytesReceived: 5, totalBytes: 10, filename };
      items.set(id, item);
      const result = outcome(url, attempt);
      if (result) {
        setTimeout(() => {
          Object.assign(item, result === 'complete' ? { state: 'complete' } : { state: 'interrupted', error: result });
          for (const listener of listeners) listener({ id, state: { current: item.state } });
        }, 5);
      }
      return id;
    },
    search: async ({ id }) => [items.get(id)].filter(Boolean),
    cancel: async id => { items.get(id).canceled = true; },
    onChanged: { addListener: listener => listeners.add(listener), removeListener: listener => listeners.delete(listener) },
  };
  return { saver: createSaver({ downloads }), downloads, asked, items, listeners };
}
const files = count => Array.from({ length: count }, (_, i) => ({ url: `u${i + 1}`, name: `UniStream/Post/0${i + 1}.jpg` }));

test('All files are saved; a hiccup is tried again, a dead link is reported', async () => {
  const { saver, asked, listeners } = downloadsThat((url, attempt) => (url === 'u2' && attempt === 1 ? 'NETWORK_FAILED' : url === 'u4' ? 'SERVER_FORBIDDEN' : 'complete'));
  const progress = [];
  const { saved, failed, last } = await saver.saveAll(files(5), { onProgress: value => progress.push(value.saved) });
  assert.equal(saved, 4);
  assert.deepEqual(failed.map(({ file, code }) => [file.url, code]), [['u4', 'SERVER_FORBIDDEN']]);
  assert.equal(last.state, 'complete');
  assert.deepEqual(asked.map(entry => entry.url).sort(), ['u1', 'u2', 'u2', 'u3', 'u4', 'u5']);
  assert.equal(asked[0].filename, 'UniStream/Post/01.jpg');
  assert.equal(progress.at(-1), 4);
  assert.equal(listeners.size, 0, 'nothing keeps listening');
});

test('Cancelling in the browser\'s own window ends the round instead of asking again and again', async () => {
  const { saver, asked } = downloadsThat(() => 'USER_CANCELED');
  const { saved, failed } = await saver.saveAll(files(9), {});
  assert.equal(saved, 0);
  assert.equal(failed.length, 9);
  assert.ok(asked.length <= 4);
});

test('Stopping cancels what is running', async () => {
  const { saver, items } = downloadsThat(() => null); // never finishes
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(saver.saveAll(files(6), { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(items.size, 4);
  assert.ok([...items.values()].every(item => item.canceled));
});

test('A name the system refuses does not lose the file', async () => {
  const { saver, downloads, asked } = downloadsThat(() => 'complete');
  downloads.asciiOnly = true;
  await saver.save({ url: 'u', name: 'UniStream/ঢাকা 2026/01.jpg' });
  assert.equal(asked[0].filename, 'UniStream/_2026/01.jpg');
});

test('Fetching: tries again after a hiccup, not after a refusal, and takes no error page for a photo', async () => {
  const answers = [];
  let asked = 0;
  globalThis.fetch = async (url, { credentials }) => {
    assert.equal(credentials, 'omit');
    asked += 1;
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const photo = () => new Response(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
  let bytes = 0;
  answers.push(new TypeError('Failed to fetch'), photo());
  assert.equal((await fetchFile('u', { onBytes: count => { bytes += count; } })).size, 7);
  assert.deepEqual([asked, bytes], [2, 7]);
  answers.push(new Response('expired', { status: 403 }));
  await assert.rejects(fetchFile('u'), { code: 'SERVER_FORBIDDEN' });
  assert.equal(asked, 3);
  answers.push(...Array.from({ length: 3 }, () => new Response('<html>Sorry</html>')));
  await assert.rejects(fetchFile('u', { onBytes: count => { bytes += count; } }), { code: 'SERVER_BAD_CONTENT' });
  assert.deepEqual([asked, bytes], [6, 7], 'what turned out useless is not counted');
});

// ── Names of qualities and titles ────────────────────────────────────────────

test('Qualities read well in both languages', () => {
  const video = (height, label) => ({ type: 'video', format_id: String(height), ext: 'mp4', resolution: `${height}p`, label });
  const list = [video(1080, '1080p Full HD · H.264'), video(720, '720p HD · AV1'), video(360, '360p Low · VP9'), { type: 'audio', format_id: 'a', ext: 'mp3', label: 'MP3 · 128kbps', resolution: '128kbps' }];
  setLanguage('en');
  assert.deepEqual(list.map(formatName), ['1080p Full HD', '720p HD', '360p Low', 'Audio only (MP3)']);
  setLanguage('bn');
  assert.deepEqual(list.map(formatName), ['1080p Full HD', '720p HD', '360p কম', 'শুধু অডিও (MP3)']);
  assert.deepEqual([...formatBadges(list)], [['1080', 'badgeBest'], ['720', 'badgeAdvised'], ['360', 'badgeSmall']]);
  assert.deepEqual([...formatBadges([list[1]])], [['720', 'badgeBest']]);
  assert.equal(formatBadges([list[3]]).size, 0);
});

test('Facebook titles lose their counters and the page name', () => {
  assert.equal(plainTitle({ title: '44K views · 429 reactions | From one wicketkeeper to another | ICC', uploader: 'ICC' }), 'From one wicketkeeper to another');
  assert.equal(plainTitle({ title: 'Part 1 | The beginning', uploader: 'Someone' }), 'Part 1 | The beginning');
  assert.equal(plainTitle({ title: '12 views in one day', uploader: '' }), '12 views in one day');
  assert.equal(plainTitle({ title: null }), '');
});
