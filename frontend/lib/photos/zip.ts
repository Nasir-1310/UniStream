// frontend/lib/photos/zip.ts
//
// A ZIP file made in the browser. Nothing is compressed: photos already are.
// The files stay Blobs, which browsers can keep on disk, so a large album
// doesn't fill a phone's memory.

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

/** The checksum a ZIP file keeps of each file. */
export async function crc32(blob: Blob): Promise<number> {
  let crc = 0xffffffff
  const reader = blob.stream().getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    for (let i = 0; i < value.length; i += 1) crc = TABLE[(crc ^ value[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** [value, size in bytes]; ZIP files are little-endian. */
type Field = [number, 2 | 4]

function fields(...list: Field[]): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(list.reduce((sum, [, size]) => sum + size, 0)))
  let at = 0
  for (const [value, size] of list) {
    if (size === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += size
  }
  return view.buffer
}

/** Past this a plain ZIP cannot describe its own contents. */
export const ZIP_LIMIT = 0xffffffff - 0x100000

export interface ZipEntry {
  name: string
  blob: Blob
}

/** Throws a RangeError when the files are too large for one ZIP. */
export async function makeZip(files: ZipEntry[], date = new Date()): Promise<Blob> {
  const total = files.reduce((sum, file) => sum + file.blob.size, 0)
  if (total > ZIP_LIMIT || files.length > 0xffff) throw new RangeError('Too large for one ZIP file')
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()

  const parts: BlobPart[] = []
  const directory: (ArrayBuffer | Uint8Array<ArrayBuffer>)[] = []
  let offset = 0
  for (const { name, blob } of files) {
    const encoded = new TextEncoder().encode(name)
    const meta: Field[] = [
      [20, 2], // needs version 2.0
      [0x0800, 2], // the name is UTF-8
      [0, 2], // stored, not compressed
      [time, 2],
      [day, 2],
      [await crc32(blob), 4],
      [blob.size, 4],
      [blob.size, 4],
      [encoded.length, 2],
      [0, 2], // no extra field
    ]
    parts.push(fields([0x04034b50, 4], ...meta), encoded, blob)
    directory.push(fields([0x02014b50, 4], [20, 2], ...meta, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), encoded)
    offset += 30 + encoded.length + blob.size
  }
  const size = directory.reduce((sum, part) => sum + part.byteLength, 0)
  const end = fields([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2])
  return new Blob([...parts, ...directory, end], { type: 'application/zip' })
}
