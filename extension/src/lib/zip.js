// zip.js: a ZIP file from Blobs, without compressing (photos and videos already are).
// Files stay Blobs, which browsers can keep on disk, so large ones don't fill the memory.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export async function crc32(blob) {
  let crc = 0xffffffff;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (let i = 0; i < value.length; i += 1) crc = TABLE[(crc ^ value[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Little-endian fields: [value, bytes] pairs. */
function fields(...pairs) {
  const view = new DataView(new ArrayBuffer(pairs.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of pairs) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return view.buffer;
}

/** Past this a plain ZIP cannot describe its own contents. */
export const ZIP_LIMIT = 0xffffffff - 0x100000;

/** @param {{name: string, blob: Blob}[]} files */
export async function makeZip(files, date = new Date()) {
  const total = files.reduce((sum, file) => sum + file.blob.size, 0);
  if (total > ZIP_LIMIT || files.length > 0xffff) throw new RangeError('Too large for one ZIP file');
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();

  const parts = [];
  const directory = [];
  let offset = 0;
  for (const { name, blob } of files) {
    const encoded = new TextEncoder().encode(name);
    // Version 2.0, UTF-8 names (bit 11), stored.
    const meta = [[20, 2], [0x0800, 2], [0, 2], [time, 2], [day, 2], [await crc32(blob), 4], [blob.size, 4], [blob.size, 4], [encoded.length, 2], [0, 2]];
    parts.push(fields([0x04034b50, 4], ...meta), encoded, blob);
    directory.push(fields([0x02014b50, 4], [20, 2], ...meta, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), encoded);
    offset += 30 + encoded.length + blob.size;
  }
  const size = directory.reduce((sum, part) => sum + part.byteLength, 0);
  const end = fields([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}
