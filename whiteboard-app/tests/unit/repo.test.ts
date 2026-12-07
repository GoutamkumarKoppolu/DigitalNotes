import { beforeEach, expect, test } from 'vitest'
import { db } from '../../src/storage/db'
import {
  addPage,
  createWorkspace,
  deletePage,
  deleteWorkspace,
  duplicatePage,
  gcAssets,
  listPages,
  putAsset,
  renamePage,
  renameWorkspace,
  reorderPages,
  savePage,
} from '../../src/storage/repo'
import { emptyCanvas } from '../../src/format/schema'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const titles = async (wsId: string) =>
  (await listPages(wsId)).map((p) => p.title)

test('P1-01/P1-02 core: create, add, rename, reorder, delete pages', async () => {
  const { workspace, page } = await createWorkspace('Placement Prep')
  expect(workspace.slug).toBe('placement-prep')
  expect(await titles(workspace.id)).toEqual(['Untitled'])

  const arrays = await addPage(workspace.id, 'Arrays')
  const bs = await addPage(workspace.id, 'Binary Search')
  const os = await addPage(workspace.id, 'OS Scheduling')
  await renamePage(page.id, 'Index')
  await reorderPages(workspace.id, [page.id, bs.id, arrays.id, os.id])
  await deletePage(os.id)
  expect(await titles(workspace.id)).toEqual([
    'Index',
    'Binary Search',
    'Arrays',
  ])
  expect((await db.pages.get(page.id))?.slug).toBe('index')
})

test('page slugs stay unique within a workspace, not across workspaces', async () => {
  const a = await createWorkspace('A')
  const b = await createWorkspace('B')
  const p1 = await addPage(a.workspace.id, 'Notes')
  const p2 = await addPage(a.workspace.id, 'Notes')
  const p3 = await addPage(b.workspace.id, 'Notes')
  expect([p1.slug, p2.slug, p3.slug]).toEqual(['notes', 'notes-2', 'notes'])
})

test('workspace slugs are unique; they follow the name until the first sync, then stay fixed', async () => {
  const one = await createWorkspace('ML Course')
  const two = await createWorkspace('ML Course')
  expect(two.workspace.slug).toBe('ml-course-2')

  // Unnamed at first (name optional), named before saving: the repo folder gets the name.
  const unnamed = await createWorkspace('')
  expect(unnamed.workspace.name).toBe('Untitled workspace')
  await renameWorkspace(unnamed.workspace.id, 'Placement Prep')
  expect((await db.workspaces.get(unnamed.workspace.id))?.slug).toBe(
    'placement-prep',
  )
  await renameWorkspace(unnamed.workspace.id, 'ML Course')
  expect((await db.workspaces.get(unnamed.workspace.id))?.slug).toBe(
    'ml-course-3',
  )

  // Once synced, renaming keeps the folder where it is.
  await db.links.put({
    workspaceId: one.workspace.id,
    repoOwner: 'o',
    repoName: 'r',
    branch: 'main',
    installationId: 1,
    lastSyncedCommitSha: null,
    lastSyncedBlobShas: {},
  })
  await renameWorkspace(one.workspace.id, 'Machine Learning')
  const ws = await db.workspaces.get(one.workspace.id)
  expect(ws?.name).toBe('Machine Learning')
  expect(ws?.slug).toBe('ml-course')
})

test('duplicate places the copy after the original with the same content', async () => {
  const { workspace, page } = await createWorkspace('W')
  const last = await addPage(workspace.id, 'Last')
  await savePage(page.id, { notesMarkdown: 'hello' })
  const copy = await duplicatePage(page.id)
  expect(await titles(workspace.id)).toEqual([
    'Untitled',
    'Untitled (copy)',
    'Last',
  ])
  expect((await db.pages.get(copy?.id ?? ''))?.notesMarkdown).toBe('hello')
  expect(last).toBeTruthy()
})

test('P3-01 core: deleting a workspace removes only its pages; unused assets are collected', async () => {
  const ml = await createWorkspace('ML Course')
  const cloud = await createWorkspace('Cloud Course')
  const hash = 'b'.repeat(64)
  await putAsset({
    hash,
    mimeType: 'image/webp',
    bytes: new Uint8Array([1]),
    width: 1,
    height: 1,
    byteSize: 1,
  })
  await savePage(ml.page.id, {
    canvas: {
      ...emptyCanvas(),
      files: {
        [hash]: { asset: `assets/${hash}.webp`, mimeType: 'image/webp' },
      },
    },
  })
  await gcAssets()
  expect(await db.assets.count()).toBe(1)
  await deleteWorkspace(ml.workspace.id)
  expect(await db.pages.where({ workspaceId: ml.workspace.id }).count()).toBe(0)
  expect(await titles(cloud.workspace.id)).toEqual(['Untitled'])
  expect(await db.assets.count()).toBe(0)
})
