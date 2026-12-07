import { expect, test } from 'vitest'
import { buildPdf } from '../../src/features/io/pdf'

const fakeJpeg = (n: number) =>
  Uint8Array.from({ length: n }, (_, i) => (i === 0 ? 0xff : i % 251))
const latin1 = (b: Uint8Array) =>
  Array.from(b, (c) => String.fromCharCode(c)).join('')

test('P3-08 core: one PDF page per board, in order, sized to the image, with a valid xref', () => {
  const pdf = latin1(
    buildPdf([
      { jpeg: fakeJpeg(100), width: 800, height: 600 },
      { jpeg: fakeJpeg(50), width: 400, height: 400 },
    ]),
  )
  expect(pdf.startsWith('%PDF-1.4')).toBe(true)
  expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true)
  expect(pdf).toContain('/Type /Pages /Count 2 /Kids [3 0 R 6 0 R]')
  expect(pdf).toContain('/MediaBox [0 0 600 450]')
  expect(pdf).toContain('/MediaBox [0 0 300 300]')
  expect((pdf.match(/\/Filter \/DCTDecode/g) ?? []).length).toBe(2)

  // Every xref entry points at the start of its object.
  const startxref = Number(/startxref\n(\d+)/.exec(pdf)?.[1])
  const table = pdf.slice(startxref).split('\n')
  const entries = table.slice(3, 3 + 8)
  entries.forEach((line, i) =>
    expect(
      pdf.slice(Number(line.slice(0, 10)), Number(line.slice(0, 10)) + 10),
    ).toMatch(new RegExp(`^${i + 1} 0 obj`)),
  )
})
