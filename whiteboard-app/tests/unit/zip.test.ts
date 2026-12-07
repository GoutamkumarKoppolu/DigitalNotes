import { strToU8, zipSync } from 'fflate'
import { expect, test } from 'vitest'
import { isSafeEntryName, safeUnzip } from '../../src/features/io/zip'

test.each([
  ['workspaces/ws/workspace.json', true],
  ['workspaces/ws/pages/p/assets/' + 'a'.repeat(64) + '.webp', true],
  ['../../evil.txt', false],
  ['workspaces/ws/../../evil', false],
  ['/etc/passwd', false],
  ['workspaces/ws/.git/config', false],
  ['workspaces/WS/x', false],
  ['other/x', false],
  ['workspaces/ws/' + 'x'.repeat(300), false],
])('isSafeEntryName(%j) = %s', (name, ok) =>
  expect(isSafeEntryName(name)).toBe(ok),
)

test('ignores junk entries, keeps workspace files', () => {
  const zip = zipSync({
    'workspaces/ws/workspace.json': strToU8('{}'),
    '__MACOSX/x': strToU8('junk'),
  })
  expect(Object.keys(safeUnzip(zip))).toEqual(['workspaces/ws/workspace.json'])
})

test('zip slip entries are rejected', () => {
  expect(() => safeUnzip(zipSync({ '../../evil.txt': strToU8('x') }))).toThrow(
    /unsafe file paths/,
  )
})

test('compression bombs and oversized zips are rejected', () => {
  const bomb = zipSync(
    { 'workspaces/ws/workspace.json': new Uint8Array(5 * 1024 * 1024) },
    { level: 9 },
  )
  expect(() => safeUnzip(bomb)).toThrow(/compression bomb/)
  const limits = {
    zipBytes: 10,
    entries: 1,
    entryBytes: 1,
    totalBytes: 1,
    ratio: 200,
  }
  expect(() => safeUnzip(bomb, limits)).toThrow(/too large/)
}, 30_000) // compresses 5 MB: slow on a busy machine

test('garbage is reported as not a zip', () => {
  expect(() => safeUnzip(new Uint8Array([1, 2, 3, 4]))).toThrow(
    /not a valid zip/,
  )
})
