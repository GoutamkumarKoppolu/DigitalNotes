import { beforeEach, expect, test } from 'vitest'
import { emptyCanvas } from '../../src/format/schema'
import type { ImportedWorkspace } from '../../src/format/serialize'
import { db } from '../../src/storage/db'
import {
  createWorkspace,
  listPages,
  storeImportedWorkspace,
} from '../../src/storage/repo'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const now = new Date().toISOString()
const imported = (
  wsId: string,
  pageId: string,
  title = 'From repo',
): ImportedWorkspace => ({
  slug: 'ml-course',
  workspace: {
    formatVersion: 1,
    id: wsId,
    name: 'ML Course',
    createdAt: now,
    updatedAt: now,
    pages: [{ id: pageId, slug: 'p', title }],
  },
  pages: [
    {
      formatVersion: 1,
      id: pageId,
      slug: 'p',
      title,
      tags: [],
      createdAt: now,
      updatedAt: now,
      canvas: emptyCanvas(),
      notes: { markdown: 'remote' },
      ocr: {},
      links: [],
    },
  ],
  assets: [],
})

test("'auto' keeps ids for a new workspace and copies with fresh ids when they already exist", async () => {
  const wsId = crypto.randomUUID()
  const pageId = crypto.randomUUID()
  expect(await storeImportedWorkspace(imported(wsId, pageId), 'auto')).toBe(
    wsId,
  )
  const copyId = await storeImportedWorkspace(imported(wsId, pageId), 'auto')
  expect(copyId).not.toBe(wsId)
  const copy = await db.workspaces.get(copyId)
  expect(copy?.slug).toBe('ml-course-2') // folder name kept unique locally
  expect((await listPages(copyId))[0].id).not.toBe(pageId)
})

test("'replace' overwrites the local copy and keeps the repo folder name", async () => {
  const wsId = crypto.randomUUID()
  const pageId = crypto.randomUUID()
  await storeImportedWorkspace(imported(wsId, pageId, 'Old'), 'auto')
  await storeImportedWorkspace(imported(wsId, pageId, 'New'), 'replace', true)
  expect((await listPages(wsId)).map((p) => p.title)).toEqual(['New'])
  expect(await db.workspaces.count()).toBe(1)
})

test("'copy' keeps both, naming the new one as coming from GitHub", async () => {
  const { workspace } = await createWorkspace('ML Course')
  const id = await storeImportedWorkspace(
    imported(crypto.randomUUID(), crypto.randomUUID()),
    'copy',
  )
  expect((await db.workspaces.get(id))?.name).toBe('ML Course (from GitHub)')
  expect(await db.workspaces.get(workspace.id)).toBeTruthy()
})
