// frontend/lib/photos/pdf.ts
//
// A PDF made in the browser, one photo per page. JPEG files go in untouched,
// so no photo loses quality.

export interface JpegInfo {
  width: number
  height: number
  /** 1 grey, 3 colour, 4 print colours (CMYK). */
  channels: number
}

export interface PdfPage extends JpegInfo {
  /** A JPEG with 1 or 3 channels. */
  blob: Blob
}

/** Size and colours of a JPEG; null for anything else. */
export function jpegInfo(bytes: Uint8Array): JpegInfo | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null
    const marker = bytes[i + 1]
    if (marker === 0xff) {
      i += 1 // padding
      continue
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2 // no content
      continue
    }
    // Baseline, extended and progressive frames are the ones PDF readers know.
    if (marker >= 0xc0 && marker <= 0xc2) {
      return {
        height: (bytes[i + 5] << 8) | bytes[i + 6],
        width: (bytes[i + 7] << 8) | bytes[i + 8],
        channels: bytes[i + 9],
      }
    }
    if (marker === 0xda || marker === 0xd9) return null
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3])
  }
  return null
}

/** A photo as the PDF can hold it: JPEGs stay as they are, other pictures are converted. */
export async function toPdfPage(blob: Blob): Promise<PdfPage> {
  const info = jpegInfo(new Uint8Array(await blob.arrayBuffer()))
  if (info && (info.channels === 1 || info.channels === 3)) return { blob, ...info }

  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  // JPEG has no transparency: show it on white, not black.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95))
  if (!jpeg) throw new Error('The picture could not be converted')
  return { blob: jpeg, width: canvas.width, height: canvas.height, channels: 3 }
}

const POINTS_PER_PIXEL = 0.75

function number(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}

/** Text as UTF-16 hex, which works for Bangla too. */
function hexText(text: string): string {
  let hex = 'FEFF'
  for (let i = 0; i < text.length; i += 1) hex += text.charCodeAt(i).toString(16).padStart(4, '0')
  return `<${hex}>`
}

export function makePdf(pages: PdfPage[], title = ''): Blob {
  const parts: BlobPart[] = []
  const offsets: number[] = []
  let length = 0

  const put = (part: string | Blob | Uint8Array<ArrayBuffer>) => {
    const value = typeof part === 'string' ? new TextEncoder().encode(part) : part
    parts.push(value)
    length += value instanceof Blob ? value.size : value.byteLength
  }
  const object = (id: number, head: string, stream?: string | Blob) => {
    offsets[id] = length
    put(`${id} 0 obj\n${head}\n`)
    if (stream !== undefined) {
      put('stream\n')
      put(stream)
      put('\nendstream\n')
    }
    put('endobj\n')
  }

  put('%PDF-1.4\n')
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])) // marks the file as binary
  object(1, '<</Type/Catalog/Pages 2 0 R>>')
  object(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}]>>`)
  object(3, `<</Title ${hexText(title)}/Producer ${hexText('UniStream Downloader')}>>`)
  pages.forEach(({ blob, width, height, channels }, i) => {
    const id = 4 + i * 3
    const w = number(width * POINTS_PER_PIXEL)
    const h = number(height * POINTS_PER_PIXEL)
    const draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`
    object(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I ${id + 2} 0 R>>>>/Contents ${id + 1} 0 R>>`)
    object(id + 1, `<</Length ${draw.length}>>`, draw)
    object(
      id + 2,
      `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/${channels === 1 ? 'DeviceGray' : 'DeviceRGB'}` +
        `/BitsPerComponent 8/Filter/DCTDecode/Length ${blob.size}>>`,
      blob,
    )
  })
  const start = length
  put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for (const offset of offsets.slice(1)) put(`${String(offset).padStart(10, '0')} 00000 n \n`)
  put(`trailer\n<</Size ${offsets.length}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${start}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}
