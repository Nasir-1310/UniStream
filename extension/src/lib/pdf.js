// pdf.js: a PDF with one photo per page. JPEG files go in untouched, so nothing loses quality.

/** Size and colours of a JPEG: { width, height, channels }, or null when it is not one. */
export function jpegInfo(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) { i += 1; continue; } // padding
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { i += 2; continue; } // no content
    // Baseline, extended and progressive frames are the ones PDF readers know.
    if (marker >= 0xc0 && marker <= 0xc2) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8], channels: bytes[i + 9] };
    }
    if (marker === 0xda || marker === 0xd9) return null;
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
  return null;
}

const POINTS_PER_PIXEL = 0.75;
const number = value => String(Math.round(value * 1000) / 1000);
/** Text as UTF-16 hex, which works for Bangla too. */
const hexText = text => `<FEFF${Array.from(text, char => Array.from({ length: char.length }, (_, i) => char.charCodeAt(i).toString(16).padStart(4, '0')).join('')).join('')}>`;

/** @param {{blob: Blob, width: number, height: number, channels: number}[]} pages */
export function makePdf(pages, title = '') {
  const parts = [];
  const offsets = [];
  let length = 0;
  const put = part => {
    const value = typeof part === 'string' ? new TextEncoder().encode(part) : part;
    parts.push(value);
    length += value.size ?? value.length;
  };
  const object = (id, head, stream) => {
    offsets[id] = length;
    put(`${id} 0 obj\n${head}\n`);
    if (stream) {
      put('stream\n');
      put(stream);
      put('\nendstream\n');
    }
    put('endobj\n');
  };

  put('%PDF-1.4\n');
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // marks the file as binary
  object(1, '<</Type/Catalog/Pages 2 0 R>>');
  object(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}]>>`);
  object(3, `<</Title ${hexText(title)}/Producer ${hexText('UniStream Downloader')}>>`);
  pages.forEach(({ blob, width, height, channels }, i) => {
    const id = 4 + i * 3;
    const w = number(width * POINTS_PER_PIXEL);
    const h = number(height * POINTS_PER_PIXEL);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    object(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I ${id + 2} 0 R>>>>/Contents ${id + 1} 0 R>>`);
    object(id + 1, `<</Length ${draw.length}>>`, draw);
    object(
      id + 2,
      `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/${channels === 1 ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode/Length ${blob.size}>>`,
      blob,
    );
  });
  const start = length;
  put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) put(`${String(offset).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<</Size ${offsets.length}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
