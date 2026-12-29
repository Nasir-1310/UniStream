import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fullSize, parseVideo, readPage } from '../src/lib/facebook.js';
import { openFacebook } from '../src/lib/flow.js';
import { parseLink } from '../src/lib/links.js';
import { FakeFacebook, photoFile, videoFile } from './fake-facebook.mjs';

const F = 'https://www.facebook.com';

function open(facebook, link, options = {}) {
  const reader = {
    async page(url) {
      const answer = facebook.respond(url);
      return readPage(answer.html, answer.url, answer.status);
    },
    hasPicture: async url => facebook.hasPicture(url),
  };
  const { target } = parseLink(link);
  return openFacebook(options.target ?? target, reader, { paceScale: 0, ...options });
}
const ids = result => result.items.map(item => item.id);
const problem = kind => error => error.name === 'FacebookProblem' && error.kind === kind;

/** A page with one post of interest between others that must never be mixed in. */
function world(post) {
  const facebook = new FakeFacebook();
  facebook.addPost({ id: '1000', media: 6 });
  const main = facebook.addPost({ id: '2000', author: 'FIFA World Cup', text: 'When brothers\nplay', ...post });
  facebook.addPost({ id: '3000', media: 9 });
  return { facebook, main, all: main.items.map(item => item.id) };
}

test('A post with up to five photos needs a single page', async () => {
  const { facebook, main, all } = world({ media: 4 });
  const result = await open(facebook, main.url);
  assert.deepEqual(ids(result), all);
  assert.equal(result.complete, true);
  assert.equal(facebook.requests.length, 1);
  assert.deepEqual([result.source.author, result.source.id, result.source.time], ['FIFA World Cup', '2000', 1_798_380_026]);
  assert.equal(result.items[0].src, photoFile(all[0]));
  assert.deepEqual([result.items[0].width, result.items[0].height], [1080, 1350]);
});

test('Sixteen photos need two pages: all of them, full size, in order, and none of the album', async () => {
  const { facebook, main, all } = world({ media: 16 });
  const progress = [];
  const result = await open(facebook, main.url, { onProgress: step => progress.push(step) });
  assert.deepEqual(ids(result), all);
  assert.ok(result.items.every(item => item.src === photoFile(item.id) && item.width === 1080 && item.height === 1350));
  assert.deepEqual([result.complete, result.reason, result.expected], [true, 'complete', 16]);
  assert.equal(facebook.requests.length, 2, 'the post, and the list of its photos');
  assert.deepEqual(facebook.pictures, [photoFile(all[5])], 'one larger file is checked for all of them');
  assert.deepEqual(progress.at(-1), { found: 16, ready: 16, expected: 16 });
});

test('Should small pictures no longer lead to large ones, every photo\'s own page is opened', async () => {
  const { facebook, main, all } = world({ media: 16 });
  facebook.enlarges = false;
  const result = await open(facebook, main.url);
  assert.deepEqual(ids(result), all);
  assert.ok(result.items.every(item => item.src === photoFile(item.id)));
  assert.equal(facebook.requests.length, 2 + 11, 'post, list, and one page for each photo without a file');
});

test('A small picture\'s address leads to the full size, unless the picture was cut', () => {
  const small = (stp, rest = '&cstp=mx2048x1365&ctp=s960x960') => `https://scontent.fdac1-1.fna.fbcdn.net/v/t39/1_n.jpg?_nc_cat=1&stp=${stp}${rest}&oh=x`;
  assert.deepEqual(fullSize(small('dst-jpg_tt6')), { uri: small('dst-jpg_tt6').replace('s960x960', 's2048x1365'), width: 2048, height: 1365 });
  assert.equal(fullSize(small('cp6_dst-jpg_tt6')).width, 2048);
  for (const other of [
    small('c0.169.1350.1350a_dst-jpg_tt6'), small('dst-jpg_fb50_tt6'), small('dst-jpg_tt6', ''), small('dst-jpg_tt6', '&cstp=mx2048x1365'),
    small('dst-jpg_tt6', '&ctp=s960x960'), small('dst-jpg_tt6').replace('fbcdn.net', 'evil.test'), 'x', null,
  ]) assert.equal(fullSize(other), null, String(other));
});

test('A post page that comes without its post is opened again', async () => {
  const { facebook, main, all } = world({ media: 6 });
  facebook.shares.set('/share/p/abc/', { to: main.url });
  for (const link of [main.url, `${F}/share/p/abc/`, `${F}/photo/?fbid=${all[1]}&set=pcb.2000`]) {
    facebook.hollow = 3;
    assert.deepEqual(ids(await open(facebook, link)), all, link);
  }
  facebook.hollow = Infinity;
  facebook.requests = [];
  await assert.rejects(open(facebook, main.url), problem('login'));
  assert.equal(facebook.requests.length, 5, 'but not for ever');
  facebook.signedIn = true;
  await assert.rejects(open(facebook, main.url), problem('nodata'));
});

test('A photo whose own page does not show it comes by way of its post', async () => {
  const { facebook, all } = world({ media: 7 });
  for (const id of [all[2], all[6]]) {
    facebook.withoutViewer.add(id);
    const result = await open(facebook, `${F}/photo/?fbid=${id}&set=a.900`);
    assert.deepEqual([ids(result), result.items[0].src, result.source.id, result.source.author], [[id], photoFile(id), '2000', 'FIFA World Cup']);
    const whole = await open(facebook, `${F}/photo/?fbid=${id}&set=pcb.2000`);
    assert.deepEqual([ids(whole), whole.source.author], [all, 'FIFA World Cup']);
  }
});

test('A post whose photos went into an album brings its own photos only', async () => {
  const { facebook, main, all } = world({ media: 8 });
  main.token = 'a.900';
  assert.deepEqual(ids(await open(facebook, main.url)), all);
});

test('The posts of a profile are never taken for the asked one', async () => {
  const { facebook } = world({ media: 3 });
  facebook.shares.set('/share/abc/', { to: `${F}/somebody` });
  facebook.shares.set('/somebody/posts/123456', { to: `${F}/somebody` });
  await assert.rejects(open(facebook, `${F}/share/abc/`), problem('unspecific'));
  facebook.signedIn = true;
  await assert.rejects(open(facebook, `${F}/somebody/posts/123456`), problem('nodata'));
});

test('Thirty-four photos: past the 24 a listing shows', async () => {
  const { facebook, main, all } = world({ media: 34 });
  const result = await open(facebook, main.url);
  assert.deepEqual(ids(result), all);
  assert.equal(result.complete, true);
});

test('Without a listing the neighbours lead to the rest, from both ends', async () => {
  for (const size of [6, 7, 34]) {
    const { facebook, main, all } = world({ media: size });
    facebook.listings = false;
    const result = await open(facebook, main.url);
    assert.deepEqual(ids(result), all, `${size} photos`);
    assert.equal(result.complete, true);
  }
});

test('A link to one photo of a post brings the whole post, from its first photo', async () => {
  const { facebook, all } = world({ media: 16 });
  const result = await open(facebook, `${F}/photo/?fbid=${all[6]}&set=pcb.2000`);
  assert.deepEqual(ids(result), all);
  assert.equal(result.source.author, 'FIFA World Cup');
});

test('A link to a group photo keeps the group in every request', async () => {
  const { facebook, all } = world({ media: 8 });
  facebook.posts.get('2000').token = 'gm.2000';
  const result = await open(facebook, `${F}/photo/?fbid=${all[2]}&set=gm.2000&idorvanity=555`);
  assert.deepEqual(ids(result), all);
  assert.ok(facebook.requests.filter(path => path.startsWith('/photo/')).every(path => path.includes('idorvanity=555')));
});

test('A post with one photo gives that photo, not the album it is stored in', async () => {
  const { facebook, main, all } = world({ media: 1 });
  const result = await open(facebook, main.url);
  assert.deepEqual(ids(result), all);
  assert.equal(result.items[0].src, photoFile(all[0]));
  assert.equal(result.complete, true);
});

test('Photos and videos of one post come together', async () => {
  const media = [{}, { type: 'video' }, {}, { type: 'video', hd: false }, {}, {}, { type: 'video' }, {}];
  const { facebook, main, all } = world({ media });
  const result = await open(facebook, main.url);
  assert.deepEqual(ids(result), all);
  assert.deepEqual(result.items.map(item => item.type), media.map(item => item.type ?? 'photo'));
  assert.equal(result.items[1].hd, videoFile(all[1], 'hd'));
  assert.deepEqual([result.items[3].hd, result.items[3].sd], [null, videoFile(all[3], 'sd')]);
  assert.equal(result.items[6].hd, videoFile(all[6], 'hd'), 'a video only the listing knew');
  assert.equal(result.items[1].duration, 65);
  assert.equal(result.complete, true);
});

test('Videos without a photo page do not cut the post in half', async () => {
  const media = [{}, {}, { type: 'video', inline: false }, {}, {}, {}, { type: 'video' }, {}, {}];
  const { facebook, main, all } = world({ media, viewerForVideos: false });
  assert.deepEqual(ids(await open(facebook, main.url)), all);
});

test('A photo that no longer opens is reported, never passed over in silence', async () => {
  const { facebook, main, all } = world({ media: 16 });
  facebook.enlarges = false;
  facebook.removed.add(all[9]);
  const result = await open(facebook, main.url);
  assert.deepEqual(ids(result), all.filter(id => id !== all[9]));
  assert.deepEqual([result.complete, result.reason, result.missing], [false, 'missing', 1]);
});

test('When Facebook stops answering, what was found is kept and the reason given', async () => {
  const { facebook, main } = world({ media: 34 });
  facebook.blockAfter = 6;
  const result = await open(facebook, main.url);
  assert.equal(result.complete, false);
  assert.equal(result.reason, 'blocked');
  assert.ok(result.items.length >= 24 && result.items.length < 34);
});

test('A post with a single video is a video', async () => {
  const { facebook, main, all } = world({ media: [{ type: 'video' }] });
  const result = await open(facebook, main.url);
  assert.deepEqual([result.kind, result.item.id, result.item.title, result.item.owner], ['video', all[0], 'When brothers\nplay', 'FIFA World Cup']);
  assert.equal(result.url, `${F}/author/videos/${all[0]}/`);
});

test('A shared post shows the original\'s photos', async () => {
  const { facebook, all } = world({ media: 3 });
  const share = facebook.addPost({ id: '4000', media: 0, shared: '2000', author: 'A Friend' });
  const result = await open(facebook, share.url);
  assert.deepEqual(ids(result), all);
  assert.equal(result.source.author, 'A Friend');
});

test('A photo from an album comes alone and offers the album', async () => {
  const { facebook, all } = world({ media: 3 });
  for (const set of ['&set=a.900', '']) {
    const result = await open(facebook, `${F}/photo/?fbid=${all[1]}${set}`);
    assert.deepEqual(ids(result), [all[1]]);
    assert.deepEqual([result.album.set, result.album.id], ['a.900', all[1]]);
    assert.deepEqual([result.source.author, result.source.text], ['FIFA World Cup', 'When brothers\nplay'], 'who posted it, and the caption');
  }
});

test('Albums: from start to end, with or without a listing, and in a circle', async () => {
  const facebook = new FakeFacebook();
  for (let i = 1; i <= 12; i += 1) facebook.addPost({ id: `${5000 + i}`, media: 3 });
  const all = facebook.albums.get('900').items.map(item => item.id);
  const progress = [];
  const listed = await open(facebook, `${F}/media/set/?set=a.900&type=3`, { onProgress: step => progress.push(step) });
  assert.deepEqual(ids(listed), all);
  assert.deepEqual([listed.complete, listed.source.title, listed.source.author], [true, 'Timeline photos', 'Test Page']);
  assert.ok(progress.every(step => step.expected === 36), 'the album says how many it has');

  facebook.listings = false;
  const single = await open(facebook, `${F}/photo/?fbid=${all[20]}&set=a.900`);
  const walked = await open(facebook, '', { target: { kind: 'album', ...single.album } });
  assert.deepEqual(ids(walked), all);
  assert.equal(walked.complete, true);

  const circle = await open(facebook, '', { target: { kind: 'album', set: 'pb.900.-2207520000', id: all[5] } });
  assert.deepEqual(ids(circle).sort(), [...all].sort());
  assert.equal(circle.complete, true);
});

test('A small album needs a single page', async () => {
  const facebook = new FakeFacebook();
  facebook.addPost({ id: '5001', media: 6, album: '77' });
  const result = await open(facebook, `${F}/media/set/?set=a.77`);
  assert.deepEqual([result.items.length, result.complete, result.source.author, facebook.requests.length], [6, true, 'Test Page', 1]);
  assert.ok(result.items.every(item => item.src === photoFile(item.id)));
});

test('Stopping an album keeps what was found, from the first photo on and without a hole', async () => {
  const facebook = new FakeFacebook();
  for (let i = 1; i <= 40; i += 1) facebook.addPost({ id: `${5000 + i}`, media: 3 });
  const all = facebook.albums.get('900').items.map(item => item.id);
  const single = await open(facebook, `${F}/photo/?fbid=${all[90]}&set=a.900`);
  for (const target of [{ kind: 'album', set: 'a.900' }, { kind: 'album', ...single.album }]) {
    const stop = new AbortController();
    const result = await open(facebook, '', { target, signal: stop.signal, onProgress: ({ ready }) => ready >= 30 && stop.abort() });
    assert.deepEqual([result.complete, result.reason], [false, 'stopped']);
    assert.ok(result.items.length >= 30 && result.items.length < 40);
    assert.deepEqual(ids(result), all.slice(0, result.items.length));
  }
});

test('Private posts: a clear reason signed out, the photos signed in', async () => {
  const { facebook, main, all } = world({ media: 7, isPrivate: true });
  await assert.rejects(open(facebook, main.url), problem('login'));
  await assert.rejects(open(facebook, `${F}/photo/?fbid=${all[0]}&set=pcb.2000`), problem('login'));
  await assert.rejects(open(facebook, `${F}/media/set/?set=a.12345`), problem('login'));
  facebook.signedIn = true;
  assert.deepEqual(ids(await open(facebook, main.url)), all);
  await assert.rejects(open(facebook, `${F}/x/posts/99999`), problem('hidden'));
});

test('A photo that is gone is asked for twice, then the viewer in a tab is offered', async () => {
  const { facebook, all } = world({ media: 3 });
  facebook.signedIn = true;
  facebook.removed.add(all[0]);
  await assert.rejects(open(facebook, `${F}/photo/?fbid=${all[0]}&set=a.900`), problem('nodata'));
  assert.equal(facebook.requests.length, 2);
});

test('A post without photos or videos says so', async () => {
  const { facebook, main } = world({ media: 0 });
  await assert.rejects(open(facebook, main.url), problem('empty'));
  await assert.rejects(open(facebook, `${F}/NASA`), problem('unspecific'));
});

test('Share links are followed, by redirect or by script', async () => {
  const { facebook, main, all } = world({ media: 6 });
  facebook.shares.set('/share/p/abc/', { to: main.url });
  facebook.shares.set('/share/xyz/', { to: main.url, byScript: true });
  facebook.shares.set('/share/loop/', { to: `${F}/share/loop/`, byScript: true });
  assert.deepEqual(ids(await open(facebook, `${F}/share/p/abc/`)), all);
  assert.deepEqual(ids(await open(facebook, `${F}/share/xyz/`)), all);
  await assert.rejects(open(facebook, `${F}/share/loop/`), error => error.name === 'FacebookProblem');
});

test('Videos: the asked one, never a suggested one', async () => {
  const { facebook, all } = world({ media: [{ type: 'video' }], text: 'My clip' });
  const [id] = all;
  facebook.shares.set('/share/v/abc/', { to: `${F}/reel/${id}/` });
  for (const link of [`${F}/watch/?v=${id}`, `${F}/author/videos/${id}/`, `${F}/reel/${id}/`, `${F}/share/v/abc/`]) {
    const result = await open(facebook, link);
    assert.deepEqual([result.kind, result.item.id, result.item.hd, result.item.owner], ['video', id, videoFile(id, 'hd'), 'FIFA World Cup'], link);
  }
  assert.equal((await open(facebook, `${F}/reel/${id}/`)).item.title, 'My clip');
  assert.equal((await open(facebook, `${F}/watch/?v=${id}`)).item.title, 'Clip & more');
  await assert.rejects(open(facebook, `${F}/watch/?v=123456`), problem('login'));
});

test('A video\'s caption is found wherever the page keeps it', () => {
  const caption = 'From the beach';
  const video = { __typename: 'Video', id: '77', videoDeliveryLegacyFields: { browser_native_hd_url: videoFile('77', 'hd') } };
  const other = { __typename: 'Story', message: { text: 'Another post' }, attachments: [{ media: { ...video, id: '88' } }] };
  const story = { __typename: 'Story', message: { text: caption }, attachments: [{ media: video }] };
  const titleOf = data => parseVideo({ data, url: '', title: 'Facebook' }, '77').title;
  assert.equal(titleOf([{ feed: [other] }, { video: { ...video, creation_story: { message: { text: caption } } } }]), caption);
  assert.equal(titleOf([{ video: { ...video, creation_story: { comet_sections: { message: { story: { message: { text: caption } } } } } } }]), caption);
  assert.equal(titleOf([{ feed: [other, story] }]), caption);
  assert.equal(titleOf([{ node: { ...other, attachments: [], comet_sections: { content: { story: { attached_story: story } } } } }]), caption, 'shared: the original\'s');
  assert.equal(titleOf([{ video: { ...video, title: { text: caption } } }]), caption);
  assert.equal(titleOf([{ feed: [other] }, { video }]), '', 'none is better than another post\'s');
});
