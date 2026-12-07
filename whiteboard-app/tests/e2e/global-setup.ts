import { chromium } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { mkdirSync, writeFileSync } from 'node:fs'

// Generates binary fixtures (03-TEST-SCENARIOS §8.4) so the repo stays small and reproducible.
export const GEN = 'tests/fixtures/generated'

/** EXIF APP1 segment with a fake GPS position (lat 12°58'N, lon 77°35'E). */
function exifGpsSegment(): Buffer {
  const tiff = Buffer.alloc(128)
  tiff.write('II', 0, 'latin1')
  tiff.writeUInt16LE(42, 2)
  tiff.writeUInt32LE(8, 4)
  // IFD0: one entry → GPS IFD pointer
  tiff.writeUInt16LE(1, 8)
  tiff.writeUInt16LE(0x8825, 10)
  tiff.writeUInt16LE(4, 12)
  tiff.writeUInt32LE(1, 14)
  tiff.writeUInt32LE(26, 18)
  tiff.writeUInt32LE(0, 22)
  // GPS IFD at 26: LatRef, Lat, LonRef, Lon
  const entries: [number, number, number, number | string][] = [
    [1, 2, 2, 'N'],
    [2, 5, 3, 80],
    [3, 2, 2, 'E'],
    [4, 5, 3, 104],
  ]
  tiff.writeUInt16LE(entries.length, 26)
  entries.forEach(([tag, type, count, value], i) => {
    const at = 28 + i * 12
    tiff.writeUInt16LE(tag, at)
    tiff.writeUInt16LE(type, at + 2)
    tiff.writeUInt32LE(count, at + 4)
    if (typeof value === 'string') tiff.write(value, at + 8, 'latin1')
    else tiff.writeUInt32LE(value, at + 8)
  })
  tiff.writeUInt32LE(0, 28 + entries.length * 12)
  const rationals = (at: number, [d, m, s]: number[]) =>
    [d, m, s].forEach((v, i) => {
      tiff.writeUInt32LE(v, at + i * 8)
      tiff.writeUInt32LE(1, at + i * 8 + 4)
    })
  rationals(80, [12, 58, 0])
  rationals(104, [77, 35, 0])
  const header = Buffer.from('Exif\0\0', 'latin1')
  const len = Buffer.alloc(2)
  len.writeUInt16BE(2 + header.length + tiff.length)
  return Buffer.concat([Buffer.from([0xff, 0xe1]), len, header, tiff])
}

export default async function globalSetup() {
  mkdirSync(GEN, { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage()
  const draw = (type: string, text: string, w: number, h: number) =>
    page.evaluate(
      ([type, text, w, h]) => {
        const c = document.createElement('canvas')
        c.width = Number(w)
        c.height = Number(h)
        const g = c.getContext('2d')
        if (!g) throw new Error('no 2d context')
        g.fillStyle = '#ffffff'
        g.fillRect(0, 0, c.width, c.height)
        g.fillStyle = '#1e40af'
        g.fillRect(20, 20, c.width - 40, 60)
        g.fillStyle = '#111111'
        g.font = 'bold 40px sans-serif'
        g.fillText(String(text), 30, 160)
        return c.toDataURL(String(type), 0.92).split(',')[1]
      },
      [type, text, w, h],
    )
  const jpeg = Buffer.from(
    await draw('image/jpeg', 'Lecture 4: Heaps', 640, 360),
    'base64',
  )
  // Insert EXIF right after the SOI marker (FFD8).
  writeFileSync(
    `${GEN}/lecture-slide-gps.jpg`,
    Buffer.concat([jpeg.subarray(0, 2), exifGpsSegment(), jpeg.subarray(2)]),
  )
  writeFileSync(
    `${GEN}/diagram.png`,
    Buffer.from(await draw('image/png', 'Client → Server', 480, 240), 'base64'),
  )
  // P1-08 / P1-09: clear black-on-white text for OCR, and a "screenshot" with a phone number.
  const textImage = (lines: string[], w: number, h: number) =>
    page.evaluate(
      ({ lines, w, h }) => {
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        const g = c.getContext('2d')
        if (!g) throw new Error('no 2d context')
        g.fillStyle = '#ffffff'
        g.fillRect(0, 0, w, h)
        g.fillStyle = '#000000'
        g.font = 'bold 48px Arial, sans-serif'
        lines.forEach((line, i) => g.fillText(line, 40, 90 + i * 80))
        return c.toDataURL('image/png').split(',')[1]
      },
      { lines, w, h },
    )
  writeFileSync(
    `${GEN}/ocr-binary-search.png`,
    Buffer.from(
      await textImage(['Binary Search: O(log n)'], 900, 160),
      'base64',
    ),
  )
  writeFileSync(
    `${GEN}/screenshot-with-phone.png`,
    Buffer.from(
      await textImage(['Contact support', 'Phone: 555-0142'], 800, 260),
      'base64',
    ),
  )

  // EC-08: twenty different images for the OCR queue.
  mkdirSync(`${GEN}/ocr-batch`, { recursive: true })
  for (let i = 1; i <= 20; i++)
    writeFileSync(
      `${GEN}/ocr-batch/slide-${i}.png`,
      Buffer.from(await textImage([`Lecture slide ${i}`], 700, 140), 'base64'),
    )

  // GH-12: random noise barely compresses, so it stays over 5 MB as WebP.
  const noise = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 3200 // ~0.84 bytes/pixel as WebP: ~6.4 MB, over the 5 MB warning
    c.height = 2400
    const g = c.getContext('2d')
    if (!g) throw new Error('no 2d context')
    const img = g.createImageData(c.width, c.height)
    for (let i = 0; i < img.data.length; i++)
      img.data[i] = i % 4 === 3 ? 255 : (Math.random() * 256) | 0
    g.putImageData(img, 0, 0)
    return c.toDataURL('image/png').split(',')[1]
  })
  writeFileSync(`${GEN}/noise-big.png`, Buffer.from(noise, 'base64'))
  await browser.close()
  makeMaliciousImports()
}

/** SEC-T07 fixtures (03-TEST-SCENARIOS §8.3), generated so huge files are never committed. */
function makeMaliciousImports() {
  const dir = `${GEN}/malicious-import`
  mkdirSync(dir, { recursive: true })
  const now = new Date().toISOString()
  const page = (
    overrides: Record<string, unknown> = {},
    files: Record<string, unknown> = {},
  ) => ({
    formatVersion: 1,
    id: '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b',
    title: 'Evil page',
    tags: [],
    createdAt: now,
    updatedAt: now,
    canvas: { elements: [], appState: {}, files },
    notes: { markdown: '' },
    ocr: {},
    links: [],
    ...overrides,
  })
  const hash = 'a'.repeat(64)
  const badAssets: Record<string, string> = {
    'asset-workflow': '../../.github/workflows/evil.yml',
    'asset-dotdot': 'assets/../../x',
    'asset-absolute': '/etc/passwd',
    'asset-windows': '..\\..\\x',
    'asset-git': '.git/config',
    'asset-nul': `assets/${hash}.webp\u0000`,
    'asset-long': `assets/${'x'.repeat(300)}.webp`,
  }
  for (const [name, asset] of Object.entries(badAssets))
    writeFileSync(
      `${dir}/${name}.page.json`,
      JSON.stringify(page({}, { [hash]: { asset, mimeType: 'image/webp' } })),
    )
  writeFileSync(
    `${dir}/format-999.page.json`,
    JSON.stringify(page({ formatVersion: 999 })),
  )
  writeFileSync(
    `${dir}/unknown-fields.page.json`,
    JSON.stringify(
      page({ title: 'Cleaned page', evil: '<script>', __proto__x: 1 }),
    ),
  )
  writeFileSync(
    `${dir}/deep-nesting.page.json`,
    '['.repeat(10_000) + ']'.repeat(10_000),
  )
  writeFileSync(
    `${dir}/huge-50mb.page.json`,
    Buffer.alloc(50 * 1024 * 1024, 0x20),
  )
  writeFileSync(
    `${dir}/remote-image.excalidraw`,
    JSON.stringify({
      type: 'excalidraw',
      version: 2,
      elements: [
        {
          id: 'img',
          type: 'image',
          x: 0,
          y: 0,
          width: 50,
          height: 50,
          fileId: 'remote',
          status: 'saved',
          link: 'javascript:alert(1)',
        },
        {
          id: 'r',
          type: 'rectangle',
          x: 100,
          y: 0,
          width: 50,
          height: 50,
          link: 'javascript:alert(1)',
        },
      ],
      appState: {},
      files: {
        remote: {
          id: 'remote',
          mimeType: 'image/png',
          dataURL: 'http://evil.example/track.png',
          created: 1,
        },
      },
    }),
  )
  writeFileSync(
    `${dir}/zip-slip.zip`,
    zipSync({
      '../../evil.txt': strToU8('x'),
      'workspaces/w/../../y.txt': strToU8('y'),
    }),
  )
  writeFileSync(
    `${dir}/zip-bomb.zip`,
    zipSync(
      { 'workspaces/bomb/workspace.json': new Uint8Array(40 * 1024 * 1024) },
      { level: 9 },
    ),
  )
}
