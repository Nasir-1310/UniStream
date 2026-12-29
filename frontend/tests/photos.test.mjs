// The files the photo gallery makes in the browser: names, ZIP, PDF, and how
// photos are fetched. Run with `npm test` (Node 22.18 or newer reads the
// TypeScript files as they are).

import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mock, test } from 'node:test'
import { crc32 as nodeCrc32 } from 'node:zlib'

// The site's modules import each other without the file extension.
registerHooks({
  resolve: (specifier, context, next) => next(/^\.\.?\/[\w/-]+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
})
const { dayOf, extensionOf, galleryName, numberName, pictureType, safeName } = await import('../lib/photos/names.ts')
const { crc32, makeZip } = await import('../lib/photos/zip.ts')
const { jpegInfo, makePdf } = await import('../lib/photos/pdf.ts')
const { PhotoFileError, fetchPhoto, inParallel, isAbort, otherAddress } = await import('../lib/photos/files.ts')

const bytesOf = async blob => Buffer.from(await blob.arrayBuffer())

// ── Names ─────────────────────────────────────────────────────────────────────

test('names work on every system', () => {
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
  }
  for (const [input, expected] of Object.entries(cases)) assert.equal(safeName(input), expected, JSON.stringify(input))
  assert.equal(safeName('one two three four', 15), 'one two three', 'cut between words')
  assert.equal(safeName('a verylongwordindeed', 12), 'a verylongwo', 'unless that loses too much')
  assert.equal(Array.from(safeName('😀'.repeat(80))).length, 60, 'never half an emoji')
  assert.equal(safeName(null, 60, 'album'), 'album')
})

test("a post's file name says who, when and which", () => {
  const time = new Date(2026, 11, 28, 9, 30).getTime() / 1000
  assert.equal(dayOf(time), '2026-12-28')
  assert.equal(dayOf(null), '')
  assert.equal(galleryName({ author: 'FIFA World Cup', time, id: '1234567075149' }), 'FIFA World Cup 2026-12-28 075149')
  assert.equal(galleryName({ author: '', title: 'Summer / 2026', time: null, id: '42' }), 'Summer 2026 42')
  assert.equal(galleryName({}), 'Facebook')
  assert.deepEqual([numberName(0, 4), numberName(9, 16), numberName(4, 250)], ['01', '10', '005'])
})

test('the type of a picture comes from its bytes', async () => {
  const type = (...head) => pictureType(new Blob([Buffer.concat(head.map(part => Buffer.from(part)))]))
  assert.equal(await type([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')
  assert.equal(await type([0x89], 'PNG\r\n'), 'image/png')
  assert.equal(await type('GIF89a'), 'image/gif')
  assert.equal(await type('RIFF', [1, 2, 3, 4], 'WEBPVP8 '), 'image/webp')
  assert.equal(await type([0, 0, 0, 0x20], 'ftypavif'), 'image/avif')
  assert.equal(await type([0, 0, 0, 0x20], 'ftypisom'), null, 'a video is no picture')
  assert.equal(await type('<!DOCTYPE html>'), null, 'nor is an error page')
  assert.equal(await type(''), null)
  assert.deepEqual(['image/jpeg', 'image/png', ''].map(extensionOf), ['jpg', 'png', 'jpg'])
})

// ── ZIP ───────────────────────────────────────────────────────────────────────

test('ZIP: names, sizes and checksums are where a ZIP reader looks for them', async () => {
  const files = [
    { name: '01.jpg', blob: new Blob(['first']) },
    { name: 'বাংলা/০২.jpg', blob: new Blob([new Uint8Array(70_000).fill(7)]) },
    { name: 'empty.txt', blob: new Blob([]) },
  ]
  for (const { blob } of files) assert.equal(await crc32(blob), nodeCrc32(await bytesOf(blob)))
  const zip = await bytesOf(await makeZip(files, new Date(2026, 11, 28, 9, 30, 20)))

  const end = zip.length - 22
  assert.equal(zip.readUInt32LE(end), 0x06054b50)
  assert.equal(zip.readUInt16LE(end + 10), 3)
  let at = zip.readUInt32LE(end + 16)
  for (const { name, blob } of files) {
    const content = await bytesOf(blob)
    assert.equal(zip.readUInt32LE(at), 0x02014b50)
    assert.equal(zip.readUInt16LE(at + 8) & 0x0800, 0x0800, 'names are marked as UTF-8')
    assert.equal(zip.readUInt32LE(at + 16), nodeCrc32(content))
    const length = zip.readUInt16LE(at + 28)
    assert.equal(zip.toString('utf8', at + 46, at + 46 + length), name)
    const local = zip.readUInt32LE(at + 42)
    assert.equal(zip.readUInt32LE(local), 0x04034b50)
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    assert.deepEqual(zip.subarray(start, start + zip.readUInt32LE(at + 24)), content)
    at += 46 + length
  }
  assert.equal(at, end)
  const huge = { size: 3e9 }
  await assert.rejects(makeZip([{ name: 'a', blob: huge }, { name: 'b', blob: huge }]), RangeError)
})

// ── PDF ───────────────────────────────────────────────────────────────────────

/** The start of a JPEG: a comment, then the frame header. */
const jpeg = (width, height, channels = 3, marker = 0xc0) =>
  Uint8Array.from([
    0xff, 0xd8, 0xff, 0xfe, 0, 4, 1, 2, 0xff, marker, 0, 17, 8,
    height >> 8, height & 255, width >> 8, width & 255, channels, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ])

test('JPEG sizes are read from the frame, and other pictures are not mistaken for one', () => {
  assert.deepEqual(jpegInfo(jpeg(2048, 1365)), { width: 2048, height: 1365, channels: 3 })
  assert.deepEqual(jpegInfo(jpeg(720, 960, 1, 0xc2)), { width: 720, height: 960, channels: 1 }, 'progressive, grey')
  assert.equal(jpegInfo(jpeg(10, 10, 3, 0xc9)), null, 'arithmetic coding: PDF readers cannot show it')
  assert.equal(jpegInfo(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), null)
  assert.equal(jpegInfo(new Uint8Array()), null)
})

test('PDF: every object is where the table says, and each photo is untouched', async () => {
  const pages = [[1080, 1350, 3], [800, 600, 1]].map(([width, height, channels]) => ({
    blob: new Blob([jpeg(width, height, channels)]), width, height, channels,
  }))
  const pdf = await bytesOf(makePdf(pages, 'ঢাকা ডায়েরি'))
  const text = pdf.toString('latin1')
  assert.ok(text.startsWith('%PDF-1.4\n') && text.endsWith('%%EOF\n'))
  const table = Number(/startxref\n(\d+)\n/.exec(text)[1])
  assert.equal(text.slice(table, table + 5), 'xref\n')
  const offsets = [...text.slice(table).matchAll(/(\d{10}) 00000 n /g)].map(match => Number(match[1]))
  assert.equal(offsets.length, 3 + 2 * 3)
  offsets.forEach((offset, i) => assert.ok(text.startsWith(`${i + 1} 0 obj\n`, offset), `object ${i + 1}`))
  assert.match(text, /\/Count 2\/Kids\[4 0 R 7 0 R\]/)
  assert.match(text, /MediaBox\[0 0 810 1012\.5\]/)
  assert.match(text, /DeviceGray/)
  for (const { blob } of pages) assert.ok(pdf.includes(await bytesOf(blob)))
  assert.match(text, /\/Title <FEFF09a209be099509be0020/, 'the title in Bangla')
})

// ── Fetching ──────────────────────────────────────────────────────────────────

const OURS = 'https://scontent-bom2-1.xx.fbcdn.net/v/t39/1_n.jpg?stp=x&oh=00_a&oe=6'
const GENERAL = 'https://scontent.xx.fbcdn.net/v/t39/1_n.jpg?stp=x&oh=00_a&oe=6'

test('another address is offered for Facebook files only', () => {
  assert.equal(otherAddress(OURS), GENERAL)
  assert.equal(otherAddress(GENERAL), null)
  assert.equal(otherAddress('https://example.com/1.jpg'), null)
  assert.equal(otherAddress('https://fbcdn.net.example.com/1.jpg'), null)
  assert.equal(otherAddress('nonsense'), null)
})

/** Answers fetch() from a list and runs the waiting times at once. */
function network(t, ...answers) {
  const asked = []
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    asked.push(url)
    const answer = answers.length > 1 ? answers.shift() : answers[0]
    if (answer === 'silence') {
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError'))))
    }
    if (answer instanceof Error) throw answer
    return answer()
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const clock = setInterval(() => t.mock.timers.tick(1000), 1)
  t.after(() => clearInterval(clock))
  return asked
}
const picture = () => new Response(jpeg(10, 10), { headers: { 'content-type': 'binary/octet-stream' } })
const page = () => new Response('<html>Sorry</html>')
const live = () => new AbortController().signal

test('a photo is fetched once when all is well, and gets its real type', async t => {
  const asked = network(t, picture)
  const blob = await fetchPhoto(OURS, live())
  assert.deepEqual([blob.type, blob.size, asked], ['image/jpeg', 27, [OURS]])
})

test('trouble with one file server is solved by the general one', async t => {
  const asked = network(t, new TypeError('Failed to fetch'), picture)
  await fetchPhoto(OURS, live())
  assert.deepEqual(asked, [OURS, GENERAL])
})

test('error pages, silence and broken connections count as failures', async t => {
  const asked = network(t, page, 'silence', () => new Response(null, { status: 502 }))
  await assert.rejects(fetchPhoto(OURS, live()), error => error instanceof PhotoFileError && error.problem === 'network')
  assert.deepEqual(asked, [OURS, GENERAL, OURS])
})

test('an expired link is not asked for again', async t => {
  const asked = network(t, () => new Response('URL signature expired', { status: 403 }))
  await assert.rejects(fetchPhoto(OURS, live()), error => error instanceof PhotoFileError && error.problem === 'expired')
  assert.equal(asked.length, 1)
})

test('stopping is not a failure', async t => {
  network(t, 'silence')
  const controller = new AbortController()
  const running = fetchPhoto(OURS, controller.signal)
  controller.abort()
  await assert.rejects(running, isAbort)
  await assert.rejects(fetchPhoto(OURS, controller.signal), isAbort)
})

test('work runs in order, a few at a time', async () => {
  let running = 0
  let most = 0
  const started = []
  await inParallel([5, 1, 4, 2, 3, 1], 3, async (ms, index) => {
    started.push(index)
    running += 1
    most = Math.max(most, running)
    await new Promise(resolve => setTimeout(resolve, ms))
    running -= 1
  })
  assert.deepEqual([started, most, running], [[0, 1, 2, 3, 4, 5], 3, 0])
  await inParallel([], 3, mock.fn())
})
