import { afterEach, expect, test, vi } from 'vitest'
import { bytesToDataURL, dataURLToBlob, download } from '../../src/lib/bytes'

afterEach(() => vi.restoreAllMocks())

test('bytes ⇄ data URL round trip, including large inputs', async () => {
  const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256)
  const url = bytesToDataURL(bytes, 'image/png')
  expect(url.startsWith('data:image/png;base64,')).toBe(true)
  const blob = dataURLToBlob(url)
  expect(blob.type).toBe('image/png')
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
})

test('dataURLToBlob falls back to a binary type when none is given', () => {
  expect(dataURLToBlob('data:;base64,AA==').type).toBe(
    'application/octet-stream',
  )
})

test('download clicks a temporary link and revokes the object URL', () => {
  vi.useFakeTimers()
  const create = vi.fn(() => 'blob:x')
  const revoke = vi.fn()
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined)
  download(new Blob(['x']), 'a.txt')
  expect(click).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(1000)
  expect(revoke).toHaveBeenCalledWith('blob:x')
  vi.useRealTimers()
})
