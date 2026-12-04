import { strToU8 } from 'fflate'
import { beforeEach, expect, test } from 'vitest'
import { emptyCanvas } from '../../src/format/schema'
import {
  filesToWorkspace,
  parseJsonFile,
  workspaceToFiles,
} from '../../src/format/serialize'
import { stableStringify } from '../../src/format/stableJson'
import { sha256Hex } from '../../src/lib/hash'
import { db, type Asset } from '../../src/storage/db'
import {
  createWorkspace,
  listPages,
  putAsset,
  savePage,
} from '../../src/storage/repo'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const enc = (v: unknown) => strToU8(stableStringify(v))
const now = new Date().toISOString()
const pageId = crypto.randomUUID()
const wsId = crypto.randomUUID()
const pageFile = (over: Record<string, unknown> = {}) => ({
  formatVersion: 1,
  id: pageId,
  title: 'P',
  tags: [],
  createdAt: now,
  updatedAt: now,
  canvas: emptyCanvas(),
  notes: { markdown: '' },
  ocr: {},
  links: [],
  ...over,
})
const wsFile = (pages = [{ id: pageId, slug: 'p', title: 'P' }]) => ({
  formatVersion: 1,
  id: wsId,
  name: 'W',
  createdAt: now,
  updatedAt: now,
  pages,
})

test('includes preview.svg when given, and fails loudly on a missing asset', async () => {
  const { workspace, page } = await createWorkspace('W')
  const ws = await db.workspaces.get(workspace.id)
  if (!ws) throw new Error('missing')
  const files = workspaceToFiles(ws, await listPages(ws.id), new Map(), {
    [page.id]: '<svg/>',
  })
  expect(
    new TextDecoder().decode(files['workspaces/w/pages/untitled/preview.svg']),
  ).toBe('<svg/>')

  const h = 'c'.repeat(64)
  await savePage(page.id, {
    canvas: {
      ...emptyCanvas(),
      files: { [h]: { asset: `assets/${h}.webp`, mimeType: 'image/webp' } },
    },
  })
  const pages = await listPages(ws.id)
  expect(() => workspaceToFiles(ws, pages, new Map())).toThrow(/Missing image/)
})

test('parseJsonFile rejects invalid UTF-8 and invalid JSON', () => {
  expect(() => parseJsonFile(new Uint8Array([0xff, 0xfe, 0xfd]), 'x')).toThrow(
    /UTF-8/,
  )
  expect(() => parseJsonFile(strToU8('{nope'), 'x')).toThrow(/not valid JSON/)
})

test.each([
  [
    'invalid folder name',
    { 'workspaces/Bad_Name/workspace.json': enc(wsFile()) },
    /folder name/,
  ],
  [
    'invalid workspace.json',
    { 'workspaces/w/workspace.json': enc({ formatVersion: 1 }) },
    /workspace.json is not valid/,
  ],
  [
    'missing page.json',
    { 'workspaces/w/workspace.json': enc(wsFile()) },
    /missing its page.json/,
  ],
  [
    'page id mismatch',
    {
      'workspaces/w/workspace.json': enc(wsFile()),
      'workspaces/w/pages/p/page.json': enc(
        pageFile({ id: crypto.randomUUID() }),
      ),
    },
    /does not match/,
  ],
])('filesToWorkspace: %s', async (_, files, why) => {
  await expect(filesToWorkspace(files)).rejects.toThrow(why)
})

test('filesToWorkspace: image reference that does not match its hash name or type', async () => {
  const h = 'd'.repeat(64)
  const other = 'e'.repeat(64)
  const page = pageFile({
    canvas: {
      ...emptyCanvas(),
      files: { [h]: { asset: `assets/${other}.webp`, mimeType: 'image/webp' } },
    },
  })
  const files = {
    'workspaces/w/workspace.json': enc(wsFile()),
    'workspaces/w/pages/p/page.json': enc(page),
  }
  await expect(filesToWorkspace(files)).rejects.toThrow(
    /invalid image reference/,
  )

  const wrongExt = pageFile({
    canvas: {
      ...emptyCanvas(),
      files: { [h]: { asset: `assets/${h}.png`, mimeType: 'image/webp' } },
    },
  })
  files['workspaces/w/pages/p/page.json'] = enc(wrongExt)
  await expect(filesToWorkspace(files)).rejects.toThrow(
    /invalid image reference/,
  )
})

test('filesToWorkspace: missing image file', async () => {
  const bytes = new Uint8Array([7])
  const h = await sha256Hex(bytes)
  const asset: Asset = {
    hash: h,
    mimeType: 'image/png',
    bytes,
    width: 1,
    height: 1,
    byteSize: 1,
  }
  await putAsset(asset)
  const page = pageFile({
    canvas: {
      ...emptyCanvas(),
      files: { [h]: { asset: `assets/${h}.png`, mimeType: 'image/png' } },
    },
  })
  const files: Record<string, Uint8Array> = {
    'workspaces/w/workspace.json': enc(wsFile()),
    'workspaces/w/pages/p/page.json': enc(page),
  }
  await expect(filesToWorkspace(files)).rejects.toThrow(/missing image/)
  files[`workspaces/w/pages/p/assets/${h}.png`] = bytes
  expect((await filesToWorkspace(files)).assets.map((a) => a.hash)).toEqual([h])
})
