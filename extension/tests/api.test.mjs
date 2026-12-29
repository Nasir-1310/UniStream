// The UniStream server: signing in, downloads over a shaky connection, and its messages in both languages.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { ApiError, createApi, normalizeLogin } from '../src/lib/api.js';
import { TEXT } from '../src/lib/i18n.js';
import { errorText, serverText } from '../src/lib/messages.js';

let server;
let api;
/** Answers for one test, by path; each a function (request, response, body, url). */
let routes;
let calls;

before(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://x');
    let body = '';
    for await (const part of request) body += part;
    calls.push({ path: url.pathname, query: url.searchParams, headers: request.headers, body: body && JSON.parse(body) });
    const answer = routes[url.pathname];
    if (answer) return answer(request, response, url);
    return response.writeHead(404).end();
  });
  await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
  api = createApi({ origin: `http://127.0.0.1:${server.address().port}`, reconnectDelayMs: 5, silenceMs: 300 });
});
after(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  routes = {};
  calls = [];
});

const json = (status, value) => (_, response) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
/** A progress stream; `end` false leaves it open and silent. */
const stream = (events, { end = true } = {}) => (_, response) => {
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  response.write(`:${' '.repeat(2048)}\n\n`);
  for (const event of events) response.write(`data: ${JSON.stringify(event)}\n\n`);
  if (end) response.end();
};
const format = { type: 'video', format_id: '136', ext: 'mp4', resolution: '720p' };
const start = (options = {}) => api.download({ url: 'https://youtu.be/x', format, source: 'attempt-2', token: 'T', ...options });

test('What people type to sign in becomes what the server knows', () => {
  const cases = {
    ' Rafi@Example.COM ': 'rafi@example.com',
    '01712345678': '+8801712345678',
    '০১৭১২-৩৪৫ ৬৭৮': '+8801712345678',
    '8801712345678': '+8801712345678',
    '+880 1712 345678': '+8801712345678',
    '008801712345678': '+8801712345678',
    '+14155552671': '+14155552671',
    '02 9876543': null,
    'rafi@example': null,
    rafi: null,
    '': null,
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(normalizeLogin(input), expected, input);
});

test('Requests carry the session, never cookies, and errors keep the server\'s words', async () => {
  routes['/auth/me'] = json(200, { user: { name: 'Rafi' } });
  assert.deepEqual(await api.me('secret'), { user: { name: 'Rafi' } });
  assert.equal(calls[0].headers.authorization, 'Bearer secret');
  assert.equal(calls[0].headers.cookie, undefined);
  routes['/auth/login'] = json(401, { detail: 'Incorrect email/phone or password.' });
  await assert.rejects(api.login('a', 'b'), error => error instanceof ApiError && error.status === 401 && error.detail === 'Incorrect email/phone or password.');
  routes['/video-info'] = json(422, { detail: [{ msg: 'Value error, Enter a link.' }, { msg: 'Too long' }] });
  await assert.rejects(api.videoInfo('x'), error => error.detail === 'Enter a link. Too long');
  routes['/video-info'] = (_, response) => response.writeHead(502).end('<html>Bad gateway</html>');
  await assert.rejects(api.videoInfo('x'), error => error.status === 502 && error.detail === null);
  const nowhere = createApi({ origin: 'http://127.0.0.1:1' });
  await assert.rejects(nowhere.me('x'), error => error.status === 0 && error.code === 'network');
});

test('A download: ticket, progress, file', async () => {
  routes['/download/ticket'] = json(200, { ticket: 'one' });
  routes['/download/progress'] = stream([{ status: 'queued', position: 1, job_id: 'j', resume: 'r' }, { status: 'downloading', percent: 40 }, { status: 'complete', token: 'file', usage: { used: 1 } }]);
  const seen = [];
  assert.deepEqual(await start({ onProgress: event => seen.push(event.status) }), { token: 'file', usage: { used: 1 } });
  assert.deepEqual(seen, ['queued', 'downloading']);
  assert.deepEqual(calls[0].body, { url: 'https://youtu.be/x', format_id: '136', ext: 'mp4', height: 720, source: 'attempt-2' });
  assert.match(api.fileUrl('a b'), /\/download\/file\?token=a%20b$/);
  await start({ format: { type: 'audio', format_id: '140', ext: 'mp3', resolution: '128kbps' }, source: '' });
  assert.deepEqual(calls[2].body, { url: 'https://youtu.be/x', format_id: '140', ext: 'mp3', height: null, source: null });
});

test('A dropped or silent connection goes on with the same download', async () => {
  routes['/download/ticket'] = json(200, { ticket: 'one' });
  const answers = [
    stream([{ status: 'starting', job_id: 'j', resume: 'r' }]), // drops
    stream([{ status: 'downloading', percent: 50 }], { end: false }), // falls silent
    stream([{ status: 'complete', token: 'file' }]),
  ];
  routes['/download/progress'] = (...args) => answers.shift()(...args);
  assert.equal((await start()).token, 'file');
  const progress = calls.filter(call => call.path === '/download/progress');
  assert.deepEqual(progress.map(call => call.query.toString()), ['ticket=one', 'job=j&resume=r', 'job=j&resume=r']);
  assert.equal(calls.filter(call => call.path === '/download/ticket').length, 1, 'no second ticket, nothing counted twice');
});

test('A connection that never comes back ends, with a reason', async () => {
  routes['/download/ticket'] = json(200, { ticket: 'one' });
  routes['/download/progress'] = stream([]);
  await assert.rejects(start(), error => error.code === 'dropped', 'before the download began');
  const first = stream([{ status: 'starting', job_id: 'j', resume: 'r' }]);
  routes['/download/progress'] = (request, response, url) => (url.searchParams.has('ticket') ? first(request, response) : response.destroy());
  await assert.rejects(start(), error => error.code === 'dropped');
});

test('Refusals from the stream: a stale ticket is renewed once, limits and lost downloads are told apart', async () => {
  let tickets = 0;
  routes['/download/ticket'] = (request, response) => { tickets += 1; return json(200, { ticket: `t${tickets}` })(request, response); };
  routes['/download/progress'] = (request, response, url) =>
    stream([url.searchParams.get('ticket') === 't1' ? { status: 'error', code: 'auth', error: 'This download link has expired. Please start the download again.' } : { status: 'complete', token: 'file' }])(request, response);
  assert.equal((await start()).token, 'file');
  assert.equal(tickets, 2);

  routes['/download/progress'] = stream([{ status: 'error', code: 'limit', error: "You've used all 3 downloads for today." }]);
  await assert.rejects(start(), error => error.isDailyLimit);
  routes['/download/progress'] = stream([{ status: 'error', code: 'gone', error: 'This download stopped while the page was away (or the server restarted). Please start it again.' }]);
  await assert.rejects(start(), error => error.code === 'gone' && !error.isDailyLimit);
  routes['/download/ticket'] = json(429, { detail: 'Too many download attempts. Try again in 5 minutes.' });
  await assert.rejects(start(), error => error.status === 429 && !error.isDailyLimit, 'pace is not the daily limit');
});

test('Stopping ends the download at once', async () => {
  routes['/download/ticket'] = json(200, { ticket: 'one' });
  routes['/download/progress'] = stream([{ status: 'downloading', percent: 5, job_id: 'j', resume: 'r' }], { end: false });
  const controller = new AbortController();
  await assert.rejects(start({ signal: controller.signal, onProgress: () => controller.abort() }), { name: 'AbortError' });
});

test('Server messages in Bangla and English', () => {
  const say = (status, detail, code) => ['bn', 'en'].map(language => errorText(new ApiError(status, detail, code), language));
  assert.deepEqual(say(401, 'Incorrect email/phone or password.'), ['ইমেইল/মোবাইল নম্বর বা পাসওয়ার্ড ভুল।', 'Incorrect email/phone or password.']);
  assert.equal(say(429, "You've used all 3 downloads for today. Your limit resets at 12:00 AM (Asia/Dhaka).")[0], 'আজকের 3টি ডাউনলোডই ব্যবহার হয়ে গেছে। আপনার সীমা আবার চালু হবে 12:00 AM (Asia/Dhaka)-এ।');
  const [bangla, english] = say(400, 'Could not fetch video info: ERROR: [facebook] 12: Cannot parse data; please report this issue on https://github.com/yt-dlp/yt-dlp/issues');
  assert.match(bangla, /প্রাইভেট/);
  assert.match(english, /private/);
  assert.equal(serverText('Something quite new.', 'bn'), 'Something quite new.', 'unknown words are never lost');
  assert.match(say(0, null, 'offline')[1], /offline/);
  assert.match(say(500, null)[0], /সমস্যা/);
  assert.doesNotMatch(say(503, 'Supabase: connection refused')[1], /Supabase/, 'details for the owner stay with the owner');
});

test('Every text exists in both languages', () => {
  assert.deepEqual(Object.keys(TEXT.bn).sort(), Object.keys(TEXT.en).sort());
  for (const [key, value] of Object.entries(TEXT.bn)) assert.equal(typeof value, typeof TEXT.en[key], key);
});
