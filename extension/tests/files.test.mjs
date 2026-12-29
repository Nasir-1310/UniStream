// Names, ZIP and PDF files.
import assert from 'node:assert/strict';
import { crc32 as nodeCrc32 } from 'node:zlib';
import { test } from 'node:test';
import { dayOf, extensionOf, numberName, safeName, sniffExtension, sourceName } from '../src/lib/names.js';
import { jpegInfo, makePdf } from '../src/lib/pdf.js';
import { crc32, makeZip } from '../src/lib/zip.js';

const bytesOf = async blob => Buffer.from(await blob.arrayBuffer());

test('Names work on every system', () => {
  const cases = {
    'a/b\\c:d*e?f"g<h>i|j%k': 'a b c d e f g h i j k',
    '  ..hidden.. ': 'hidden',
    'line one\nline two\ttab': 'line one line two tab',
    'zero\u200bwidth\u202egnp': 'zerowidthgnp',
    CON: '_CON',
    lpt1: '_lpt1',
    'বাংলা নাম 😀': 'বাংলা নাম 😀',
    '': 'facebook',
    '???': 'facebook',
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(safeName(input), expected, JSON.stringify(input));
  assert.equal(safeName('one two three four', { max: 15 }), 'one two three', 'cut between words');
  assert.equal(safeName('a verylongwordindeed', { max: 12 }), 'a verylongwo', 'unless that loses too much');
  assert.equal(Array.from(safeName('😀'.repeat(80))).length, 60, 'never half an emoji');
  assert.equal(safeName(null, { fallback: 'video' }), 'video');
});

test('A post\'s folder says who, when and which', () => {
  const time = new Date(2026, 11, 28, 9, 30).getTime() / 1000;
  assert.equal(dayOf(time), '2026-12-28');
  assert.equal(sourceName({ author: 'FIFA World Cup', time, id: '1234567075149' }), 'FIFA World Cup 2026-12-28 075149');
  assert.equal(sourceName({ author: '', title: 'Summer / 2026', time: null, id: '42' }), 'Summer 2026 42');
  assert.equal(sourceName(null), 'Facebook');
  assert.deepEqual([numberName(0, 4), numberName(9, 16), numberName(4, 250), numberName(1500, 2000)], ['01', '10', '005', '1501']);
});

test('File types come from what is sent, not from what the path says', async () => {
  assert.equal(extensionOf('https://x.fbcdn.net/v/1_n.png?stp=dst-jpg_tt6&oh=1', 'photo'), 'jpg');
  assert.equal(extensionOf('https://x.fbcdn.net/v/1_n.png?oh=1', 'photo'), 'png');
  assert.equal(extensionOf('https://x.fbcdn.net/v/1_n.jpg?stp=c0.1a_dst-webp_p5', 'photo'), 'webp');
  assert.equal(extensionOf('https://x.fbcdn.net/v/1', 'photo'), 'jpg');
  assert.equal(extensionOf('https://x.fbcdn.net/v/1.mp4', 'video'), 'mp4');
  const sniff = (...head) => sniffExtension(new Blob([Buffer.concat(head.map(part => Buffer.from(part)))]));
  assert.equal(await sniff([0xff, 0xd8, 0xff, 0xe0]), 'jpg');
  assert.equal(await sniff([0x89], 'PNG\r\n'), 'png');
  assert.equal(await sniff('RIFF', [1, 2, 3, 4], 'WEBPVP8 '), 'webp');
  assert.equal(await sniff([0, 0, 0, 0x20], 'ftypisom'), 'mp4');
  assert.equal(await sniff([0, 0, 0, 0x20], 'ftypavif'), 'avif');
  assert.equal(await sniff('<!DOCTYPE html>'), null, 'an error page is no picture');
  assert.equal(await sniff(''), null);
});

test('ZIP: names, sizes and checksums where a ZIP reader looks for them', async () => {
  const files = [
    { name: '01.jpg', blob: new Blob(['first']) },
    { name: 'বাংলা/০২.mp4', blob: new Blob([new Uint8Array(70_000).fill(7)]) },
    { name: 'empty.txt', blob: new Blob([]) },
  ];
  for (const { blob } of files) assert.equal(await crc32(blob), nodeCrc32(await bytesOf(blob)));
  const zip = await bytesOf(await makeZip(files, new Date(2026, 11, 28, 9, 30, 20)));

  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 3);
  let at = zip.readUInt32LE(end + 16);
  for (const { name, blob } of files) {
    const content = await bytesOf(blob);
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    assert.equal(zip.readUInt16LE(at + 8) & 0x0800, 0x0800, 'names are marked as UTF-8');
    assert.equal(zip.readUInt32LE(at + 16), nodeCrc32(content));
    const length = zip.readUInt16LE(at + 28);
    assert.equal(zip.toString('utf8', at + 46, at + 46 + length), name);
    const local = zip.readUInt32LE(at + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    assert.deepEqual(zip.subarray(start, start + zip.readUInt32LE(at + 24)), content);
    at += 46 + length;
  }
  assert.equal(at, end);
  const huge = { size: 3e9 };
  await assert.rejects(makeZip([{ name: 'a', blob: huge }, { name: 'b', blob: huge }]), RangeError);
});

/** The start of a JPEG: a comment, then the frame header. */
const jpeg = (width, height, channels = 3, marker = 0xc0) =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xfe, 0, 4, 1, 2, 0xff, marker, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, channels, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

test('JPEG sizes are read from the frame, other pictures are not mistaken for one', () => {
  assert.deepEqual(jpegInfo(jpeg(2048, 1365)), { width: 2048, height: 1365, channels: 3 });
  assert.deepEqual(jpegInfo(jpeg(720, 960, 1, 0xc2)), { width: 720, height: 960, channels: 1 }, 'progressive, grey');
  assert.equal(jpegInfo(jpeg(10, 10, 3, 0xc9)), null, 'arithmetic coding: PDF readers cannot show it');
  assert.equal(jpegInfo(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), null);
  assert.equal(jpegInfo(new Uint8Array()), null);
});

test('PDF: every object is where the table says, and each photo is untouched', async () => {
  const pages = [[1080, 1350, 3], [800, 600, 1]].map(([width, height, channels]) => ({ blob: new Blob([jpeg(width, height, channels)]), width, height, channels }));
  const pdf = await bytesOf(makePdf(pages, 'ঢাকা ডায়েরি'));
  const text = pdf.toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n') && text.endsWith('%%EOF\n'));
  const table = Number(/startxref\n(\d+)\n/.exec(text)[1]);
  assert.equal(text.slice(table, table + 5), 'xref\n');
  const offsets = [...text.slice(table).matchAll(/(\d{10}) 00000 n /g)].map(match => Number(match[1]));
  assert.equal(offsets.length, 3 + 2 * 3);
  offsets.forEach((offset, i) => assert.ok(text.startsWith(`${i + 1} 0 obj\n`, offset), `object ${i + 1}`));
  assert.match(text, /\/Count 2\/Kids\[4 0 R 7 0 R\]/);
  assert.match(text, /MediaBox\[0 0 810 1012\.5\]/);
  assert.match(text, /DeviceGray/);
  for (const { blob } of pages) assert.ok(pdf.includes(await bytesOf(blob)));
  assert.match(text, /\/Title <FEFF09a209be099509be0020/, 'the title in Bangla');
});
