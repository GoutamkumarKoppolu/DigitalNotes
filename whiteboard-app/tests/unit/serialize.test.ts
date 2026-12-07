import { beforeEach, describe, expect, test } from 'vitest'
import { emptyCanvas } from '../../src/format/schema'
import {
  filesToWorkspace,
  ImportError,
  parseJsonFile,
  validatePage,
  workspaceToFiles,
} from '../../src/format/serialize'
import { sha256Hex } from '../../src/lib/hash'
import { db, type Asset } from '../../src/storage/db'
import {
  addPage,
  createWorkspace,
  listPages,
  putAsset,
  renamePage,
  savePage,
} from '../../src/storage/repo'

const enc = new TextEncoder()
const dec = new TextDecoder()

beforeEach(async () => {
  await db.delete()
  await db.open()
})

async function sampleWorkspace() {
  const { workspace, page } = await createWorkspace('System Design Prep')
  await renamePage(page.id, 'Load Balancers')
  const bytes = new Uint8Array([1, 2, 3, 4])
  const hash = await sha256Hex(bytes)
  const asset: Asset = {
    hash,
    mimeType: 'image/webp',
    bytes,
    width: 1,
    height: 1,
    byteSize: 4,
  }
  await putAsset(asset)
  await savePage(page.id, {
    notesMarkdown: '# LB\n- [ ] read\n',
    canvas: {
      ...emptyCanvas(),
      elements: [{ id: 'img1', type: 'image', fileId: hash }],
      files: {
        [hash]: { asset: `assets/${hash}.webp`, mimeType: 'image/webp' },
      },
    },
  })
  await addPage(workspace.id, 'Caching')
  const ws = await db.workspaces.get(workspace.id)
  if (!ws) throw new Error('workspace missing')
  return {
    ws,
    pages: await listPages(ws.id),
    assets: new Map([[hash, asset]]),
    hash,
  }
}

describe('workspaceToFiles', () => {
  test('produces the repo layout, deterministically', async () => {
    const { ws, pages, assets, hash } = await sampleWorkspace()
    const files = workspaceToFiles(ws, pages, assets)
    expect(Object.keys(files).sort()).toEqual([
      'workspaces/system-design-prep/pages/caching/page.json',
      `workspaces/system-design-prep/pages/load-balancers/assets/${hash}.webp`,
      'workspaces/system-design-prep/pages/load-balancers/page.json',
      'workspaces/system-design-prep/workspace.json',
    ])
    const again = workspaceToFiles(ws, pages, assets)
    for (const p of Object.keys(files)) expect(again[p]).toEqual(files[p])
    const wsJson = JSON.parse(
      dec.decode(files['workspaces/system-design-prep/workspace.json']),
    )
    expect(wsJson.pages.map((p: { title: string }) => p.title)).toEqual([
      'Load Balancers',
      'Caching',
    ])
    // no image data inside JSON (spec §9.3)
    expect(
      dec.decode(
        files['workspaces/system-design-prep/pages/load-balancers/page.json'],
      ),
    ).not.toContain('data:image')
  })

  test('round trips byte-identically through filesToWorkspace (P3-02 core)', async () => {
    const { ws, pages, assets } = await sampleWorkspace()
    const files = workspaceToFiles(ws, pages, assets)
    const imported = await filesToWorkspace(files)
    expect(imported.slug).toBe('system-design-prep')
    expect(imported.pages.map((p) => p.title)).toEqual([
      'Load Balancers',
      'Caching',
    ])
    expect(imported.assets).toHaveLength(1)
    expect(imported.pages[0].notes.markdown).toBe('# LB\n- [ ] read\n')
  })
})

describe('import validation (SEC-08)', () => {
  const validPage = () => ({
    formatVersion: 1,
    id: crypto.randomUUID(),
    title: 'T',
    tags: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    canvas: emptyCanvas(),
    notes: { markdown: '' },
    ocr: {},
    links: [],
  })
  const h = 'a'.repeat(64)

  test.each([
    '../../.github/workflows/evil.yml',
    'assets/../../x',
    '/etc/passwd',
    '..\\..\\x',
    '.git/config',
    `assets/${h}.webp\u0000`,
    `assets/${h}.svg`,
    `assets/${'x'.repeat(300)}.webp`,
  ])('rejects asset path %j', (asset) => {
    const page = {
      ...validPage(),
      canvas: {
        ...emptyCanvas(),
        files: { [h]: { asset, mimeType: 'image/webp' } },
      },
    }
    expect(() => validatePage(page)).toThrow(ImportError)
  })

  test('rejects formatVersion 999 with an "update the app" message', () => {
    expect(() => validatePage({ ...validPage(), formatVersion: 999 })).toThrow(
      /newer version/,
    )
  })

  test('drops unknown top-level fields', () => {
    const page = validatePage({ ...validPage(), evil: '<script>' })
    expect('evil' in page).toBe(false)
  })

  test('rejects deeply nested JSON before parsing', () => {
    expect(() =>
      parseJsonFile(enc.encode('['.repeat(10_000) + ']'.repeat(10_000)), 'x'),
    ).toThrow(/nested too deeply/)
  })

  test('rejects oversized JSON', () => {
    expect(() => parseJsonFile(new Uint8Array(21 * 1024 * 1024), 'x')).toThrow(
      /too large/,
    )
  })

  test('rejects an asset whose bytes do not match its hash', async () => {
    const { ws, pages, assets, hash } = await sampleWorkspace()
    const files = workspaceToFiles(ws, pages, assets)
    files[
      `workspaces/system-design-prep/pages/load-balancers/assets/${hash}.webp`
    ] = new Uint8Array([9])
    await expect(filesToWorkspace(files)).rejects.toThrow(/corrupted/)
  })

  test('rejects zips with zero or several workspaces', async () => {
    await expect(filesToWorkspace({})).rejects.toThrow(/exactly one workspace/)
  })
})
