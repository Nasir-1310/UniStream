import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractLink, parseLink } from '../src/lib/links.js';

const target = link => {
  const parsed = parseLink(link);
  assert.ok(parsed.ok, `${link} should be supported`);
  return parsed.target;
};
const F = 'https://www.facebook.com';

test('Facebook links lead to what they show', () => {
  const cases = [
    [`${F}/fifaworldcup/posts/pfbid028gbeHye65jx`, { kind: 'post', ids: ['pfbid028gbeHye65jx'], url: `${F}/fifaworldcup/posts/pfbid028gbeHye65jx` }],
    [`${F}/page/posts/some-title/10158794541234567/?__cft__[0]=x&comment_id=5`, { kind: 'post', ids: ['10158794541234567'], url: `${F}/page/posts/some-title/10158794541234567` }],
    [`https://m.facebook.com/story.php?story_fbid=pfbid0abc&id=61550`, { kind: 'post', ids: ['pfbid0abc'], url: `${F}/permalink.php?story_fbid=pfbid0abc&id=61550` }],
    [`${F}/permalink.php?story_fbid=123456&id=99`, { kind: 'post', ids: ['123456'], url: `${F}/permalink.php?story_fbid=123456&id=99` }],
    [`${F}/groups/164828000315060/permalink/764967300301124/`, { kind: 'post', ids: ['764967300301124'], url: `${F}/groups/164828000315060/permalink/764967300301124` }],
    [`${F}/groups/mygroup/posts/123456789/?ref=share`, { kind: 'post', ids: ['123456789'], url: `${F}/groups/mygroup/posts/123456789` }],
    [`${F}/groups/mygroup/?multi_permalinks=123456789&hoisted_section_header_type=x`, { kind: 'post', ids: ['123456789'], url: `${F}/groups/mygroup/posts/123456789/` }],
    [`${F}/photo/?fbid=1674859178009120&set=pcb.1674859434675761`, { kind: 'set', id: '1674859178009120', set: 'pcb.1674859434675761', extra: {} }],
    [`${F}/photo/?fbid=11111&set=gm.22222&idorvanity=33333`, { kind: 'set', id: '11111', set: 'gm.22222', extra: { idorvanity: '33333' } }],
    [`${F}/photo.php?fbid=11111&set=a.22222&type=3`, { kind: 'photo', id: '11111', set: 'a.22222', extra: {} }],
    [`${F}/photo.php?fbid=11111&set=pb.100044.-2207520000&type=3`, { kind: 'photo', id: '11111', set: 'pb.100044.-2207520000', extra: {} }],
    [`https://web.facebook.com/photo?fbid=11111`, { kind: 'photo', id: '11111', set: null, extra: {} }],
    [`${F}/someone/photos/a.12345/67890/`, { kind: 'photo', id: '67890', set: 'a.12345', extra: {} }],
    [`${F}/someone/photos/pcb.12345/67890/?type=3`, { kind: 'set', id: '67890', set: 'pcb.12345', extra: {} }],
    [`${F}/media/set/?set=a.638015145026867&type=3`, { kind: 'album', set: 'a.638015145026867' }],
    [`${F}/media/set/?set=pcb.555`, { kind: 'set', id: null, set: 'pcb.555', extra: {} }],
    [`${F}/watch/?v=647537299265662`, { kind: 'video', id: '647537299265662', url: `${F}/watch/?v=647537299265662` }],
    [`${F}/watch/live/?ref=x&v=1823658634322275`, { kind: 'video', id: '1823658634322275', url: `${F}/watch/?v=1823658634322275` }],
    [`${F}/video.php?v=637842556329505&fref=nf`, { kind: 'video', id: '637842556329505', url: `${F}/watch/?v=637842556329505` }],
    [`${F}/photo.php?v=637842556329505`, { kind: 'video', id: '637842556329505', url: `${F}/watch/?v=637842556329505` }],
    [`${F}/cnn/videos/10155529876156509/`, { kind: 'video', id: '10155529876156509', url: `${F}/cnn/videos/10155529876156509/` }],
    [`${F}/someone/videos/vb.22819070941/10153870694020942/?type=2`, { kind: 'video', id: '10153870694020942', url: `${F}/someone/videos/vb.22819070941/10153870694020942/` }],
    [`${F}/someone/videos/pcb.777/88888/`, { kind: 'set', id: '88888', set: 'pcb.777', extra: {} }],
    [`${F}/reel/1150636967798684/?s=single_unit`, { kind: 'video', id: '1150636967798684', url: `${F}/reel/1150636967798684/` }],
    [`${F}/share/v/1E34kKxDkN/`, { kind: 'video', id: null, url: `${F}/share/v/1E34kKxDkN/` }],
    [`${F}/share/r/1AbCdEf/?mibextid=x`, { kind: 'video', id: null, url: `${F}/share/r/1AbCdEf/` }],
    [`${F}/share/p/1AbCdEf/`, { kind: 'share', url: `${F}/share/p/1AbCdEf/` }],
    [`${F}/share/1AbCdEf/`, { kind: 'share', url: `${F}/share/1AbCdEf/` }],
    ['https://fb.watch/abc123/', { kind: 'video', id: null, url: 'https://fb.watch/abc123/' }],
    [`${F}/login/?next=${encodeURIComponent(`${F}/photo/?fbid=11111&set=pcb.22222`)}`, { kind: 'set', id: '11111', set: 'pcb.22222', extra: {} }],
    [`https://l.facebook.com/l.php?u=${encodeURIComponent('https://www.facebook.com/reel/98765')}&h=x`, { kind: 'video', id: '98765', url: `${F}/reel/98765/` }],
    [`${F}/plugins/video.php?href=${encodeURIComponent(`${F}/gov.sg/videos/10154383743583686/`)}&width=560`, { kind: 'video', id: '10154383743583686', url: `${F}/gov.sg/videos/10154383743583686/` }],
    [`${F}/`, { kind: 'other', page: 'home' }],
    [`${F}/NASA`, { kind: 'other', page: 'profile' }],
    [`${F}/NASA/photos`, { kind: 'other', page: 'profile' }],
    [`${F}/groups/mygroup/`, { kind: 'other', page: 'group' }],
    [`${F}/stories/123456/UzpfSVND/`, { kind: 'other', page: 'story' }],
    [`${F}/watch/`, { kind: 'other', page: 'videos' }],
  ];
  for (const [link, expected] of cases) assert.deepEqual(target(link), expected, link);
});

test('YouTube and Instagram links go to the server, home pages are not specific', () => {
  for (const link of ['https://www.youtube.com/watch?v=abc', 'https://youtu.be/abc?si=x', 'https://m.youtube.com/shorts/abc', 'https://www.instagram.com/reel/abc/', 'https://www.instagram.com/someone/p/abc/']) {
    assert.deepEqual(target(link), { kind: 'server', specific: true }, link);
  }
  for (const link of ['https://www.youtube.com/', 'https://www.youtube.com/@channel', 'https://www.instagram.com/someone/']) {
    assert.deepEqual(target(link), { kind: 'server', specific: false }, link);
  }
});

test('Pasted text, missing https and look-alike sites', () => {
  assert.equal(extractLink('দেখুন! https://fb.watch/abc123/।'), 'https://fb.watch/abc123/');
  assert.equal(extractLink('Watch (https://youtu.be/abc).'), 'https://youtu.be/abc');
  assert.equal(parseLink('youtube.com/watch?v=abc').url, 'https://youtube.com/watch?v=abc');
  assert.deepEqual(parseLink('   '), { ok: false, reason: 'empty' });
  for (const link of ['https://example.com/x', 'https://facebook.com.evil.test/photo/?fbid=11111', 'https://notfacebook.com/', 'hello world', 'javascript:alert(1)', 'https://www.facebook.com/login/?next=javascript:alert(1)']) {
    const parsed = parseLink(link);
    assert.ok(!parsed.ok || parsed.target.kind === 'other', link);
    if (parsed.ok) assert.match(parsed.url, /^https:/);
  }
});
