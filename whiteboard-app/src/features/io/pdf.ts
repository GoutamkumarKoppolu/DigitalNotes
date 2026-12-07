// F-IO-04: a minimal PDF writer — one JPEG image per page, page sized to the image.
// shortcut: no text layer (the PDF is a picture of each board); add one if search in PDFs matters.

export interface PdfImage {
  jpeg: Uint8Array // baseline JPEG (DCTDecode)
  width: number // pixels
  height: number
}

const enc = new TextEncoder()
const PX_TO_PT = 0.75 // 96 dpi → 72 pt/inch

export function buildPdf(images: PdfImage[]): Uint8Array {
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part
    chunks.push(bytes)
    length += bytes.length
  }
  const object = (id: number, body: () => void) => {
    offsets[id] = length
    push(`${id} 0 obj\n`)
    body()
    push('\nendobj\n')
  }

  // Object ids: 1 catalog, 2 page tree, then per page: page, contents, image.
  const pageIds = images.map((_, i) => 3 + i * 3)
  push('%PDF-1.4\n%âãÏÓ\n')
  object(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'))
  object(2, () =>
    push(
      `<< /Type /Pages /Count ${images.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`,
    ),
  )
  images.forEach((img, i) => {
    const [pageId, contentId, imageId] = [
      pageIds[i],
      pageIds[i] + 1,
      pageIds[i] + 2,
    ]
    const w = +(img.width * PX_TO_PT).toFixed(2)
    const h = +(img.height * PX_TO_PT).toFixed(2)
    object(pageId, () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    )
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`
    object(contentId, () =>
      push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
    )
    object(imageId, () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.length} >>\nstream\n`,
      )
      push(img.jpeg)
      push('\nendstream')
    })
  })

  const count = pageIds.length * 3 + 3
  const xref = length
  push(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let id = 1; id < count; id++)
    push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  const out = new Uint8Array(length)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}
