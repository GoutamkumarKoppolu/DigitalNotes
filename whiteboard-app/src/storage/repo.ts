import { emptyCanvas, type CanvasData } from '../format/schema'
import type { ImportedWorkspace } from '../format/serialize'
import { slugify } from '../lib/slug'
import { db, type Asset, type Page, type Workspace } from './db'

const now = () => new Date().toISOString()
const uuid = () => crypto.randomUUID()

function newPage(
  workspaceId: string,
  title: string,
  slug: string,
  canvas = emptyCanvas(),
): Page {
  const t = now()
  return {
    id: uuid(),
    workspaceId,
    title,
    slug,
    tags: [],
    createdAt: t,
    updatedAt: t,
    canvas,
    notesMarkdown: '',
    ocr: {},
    links: [],
  }
}

export const listWorkspaces = () => db.workspaces.orderBy('slug').toArray()

export async function listPages(workspaceId: string): Promise<Page[]> {
  const [ws, pages] = await Promise.all([
    db.workspaces.get(workspaceId),
    db.pages.where({ workspaceId }).toArray(),
  ])
  const order = ws?.pageOrder ?? []
  return pages.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
}

export async function createWorkspace(
  name: string,
): Promise<{ workspace: Workspace; page: Page }> {
  return db.transaction('rw', db.workspaces, db.pages, async () => {
    const id = uuid()
    const taken = (await db.workspaces.toArray()).map((w) => w.slug)
    const page = newPage(id, 'Untitled', 'untitled')
    const t = now()
    const workspace: Workspace = {
      id,
      name: name.trim() || DEFAULT_WORKSPACE_NAME,
      slug: slugify(name, taken, 'workspace', id),
      createdAt: t,
      updatedAt: t,
      pageOrder: [page.id],
    }
    await db.workspaces.add(workspace)
    await db.pages.add(page)
    return { workspace, page }
  })
}

export const DEFAULT_WORKSPACE_NAME = 'Untitled workspace'

// The slug names the repo folder. It follows the name until the first sync; after that it is
// fixed, because moving a whole workspace folder on rename would surprise users who browse
// their repo.
export const renameWorkspace = (id: string, name: string) =>
  db.transaction('rw', db.workspaces, db.links, async () => {
    const changes: Partial<Workspace> = {
      name: name.trim() || DEFAULT_WORKSPACE_NAME,
      updatedAt: now(),
    }
    if (!(await db.links.get(id))) {
      const taken = (await db.workspaces.toArray())
        .filter((w) => w.id !== id)
        .map((w) => w.slug)
      changes.slug = slugify(name, taken, 'workspace', id)
    }
    await db.workspaces.update(id, changes)
  })

/** Local only: never touches GitHub (spec §8). */
export async function deleteWorkspace(id: string) {
  await db.transaction('rw', db.workspaces, db.pages, db.links, async () => {
    await db.pages.where({ workspaceId: id }).delete()
    await db.workspaces.delete(id)
    await db.links.delete(id) // the local link only; the repo is untouched
  })
  await gcAssets()
}

async function takenPageSlugs(workspaceId: string, exceptPageId?: string) {
  return (await db.pages.where({ workspaceId }).toArray())
    .filter((p) => p.id !== exceptPageId)
    .map((p) => p.slug)
}

export async function addPage(
  workspaceId: string,
  title = 'Untitled',
  canvas?: CanvasData,
): Promise<Page> {
  return db.transaction('rw', db.workspaces, db.pages, async () => {
    const id = uuid()
    const page = newPage(
      workspaceId,
      title,
      slugify(title, await takenPageSlugs(workspaceId), 'page', id),
      canvas,
    )
    page.id = id
    await db.pages.add(page)
    const ws = await db.workspaces.get(workspaceId)
    if (!ws) throw new Error('Workspace not found')
    await db.workspaces.update(workspaceId, {
      pageOrder: [...ws.pageOrder, id],
      updatedAt: now(),
    })
    return page
  })
}

export async function renamePage(id: string, title: string) {
  await db.transaction('rw', db.pages, async () => {
    const page = await db.pages.get(id)
    if (!page) return
    const clean = title.trim() || 'Untitled'
    const slug = slugify(
      clean,
      await takenPageSlugs(page.workspaceId, id),
      'page',
      id,
    )
    await db.pages.update(id, { title: clean, slug, updatedAt: now() })
  })
}

export async function duplicatePage(id: string): Promise<Page | undefined> {
  const page = await db.pages.get(id)
  if (!page) return
  return db.transaction('rw', db.workspaces, db.pages, async () => {
    const copy = await addPage(
      page.workspaceId,
      `${page.title} (copy)`,
      structuredClone(page.canvas),
    )
    const extra = {
      notesMarkdown: page.notesMarkdown,
      tags: [...page.tags],
      ocr: { ...page.ocr },
    }
    await db.pages.update(copy.id, extra)
    const ws = await db.workspaces.get(page.workspaceId)
    if (ws) {
      // place the copy right after the original
      const order = ws.pageOrder.filter((p) => p !== copy.id)
      order.splice(order.indexOf(id) + 1, 0, copy.id)
      await db.workspaces.update(ws.id, { pageOrder: order })
    }
    return { ...copy, ...extra }
  })
}

export async function deletePage(id: string) {
  await db.transaction('rw', db.workspaces, db.pages, async () => {
    const page = await db.pages.get(id)
    if (!page) return
    await db.pages.delete(id)
    const ws = await db.workspaces.get(page.workspaceId)
    if (ws)
      await db.workspaces.update(ws.id, {
        pageOrder: ws.pageOrder.filter((p) => p !== id),
        updatedAt: now(),
      })
  })
  await gcAssets()
}

export async function reorderPages(workspaceId: string, pageOrder: string[]) {
  await db.workspaces.update(workspaceId, { pageOrder, updatedAt: now() })
}

type PageContent = Partial<
  Pick<Page, 'canvas' | 'notesMarkdown' | 'tags' | 'ocr' | 'links'>
>

/** Content edits only; view changes (zoom/scroll) must not call this (spec §8). */
export const savePage = (id: string, content: PageContent) =>
  db.pages.update(id, { ...content, updatedAt: now() })

export async function putAsset(asset: Asset) {
  if (!(await db.assets.get(asset.hash))) await db.assets.add(asset)
}

/** Delete assets no page references any more (e.g. after redact or page delete). */
export async function gcAssets() {
  await db.transaction('rw', db.pages, db.assets, async () => {
    const used = new Set<string>()
    await db.pages.each((p) =>
      Object.keys(p.canvas.files).forEach((h) => used.add(h)),
    )
    const unused = (await db.assets.toCollection().primaryKeys()).filter(
      (h) => !used.has(h),
    )
    await db.assets.bulkDelete(unused)
  })
}

/**
 * Save a validated imported workspace (zip import, Open from GitHub).
 * - 'auto': keep its ids unless they already exist here, then import as a copy with new ids.
 * - 'replace': overwrite the local workspace with the same id (Open from GitHub → Replace local).
 * - 'copy': always new ids (Keep both).
 * `keepSlug` keeps the repo folder name, which a linked workspace must use.
 */
export async function storeImportedWorkspace(
  imported: ImportedWorkspace,
  mode: 'auto' | 'replace' | 'copy',
  keepSlug = false,
): Promise<string> {
  const existing = new Set([
    ...(await db.workspaces.toCollection().primaryKeys()),
    ...(await db.pages.toCollection().primaryKeys()),
  ])
  const clash =
    existing.has(imported.workspace.id) ||
    imported.pages.some((p) => existing.has(p.id))
  const fresh = mode === 'copy' || (mode === 'auto' && clash)
  const id = fresh ? uuid() : imported.workspace.id
  const pages: Page[] = imported.pages.map((p) => ({
    id: fresh ? uuid() : p.id,
    workspaceId: id,
    title: p.title,
    slug: p.slug,
    tags: p.tags,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    canvas: p.canvas,
    notesMarkdown: p.notes.markdown,
    ocr: p.ocr,
    links: p.links,
  }))
  const taken = (await db.workspaces.toArray())
    .filter((w) => w.id !== id)
    .map((w) => w.slug)
  const name =
    mode === 'copy'
      ? `${imported.workspace.name} (from GitHub)`
      : imported.workspace.name
  const workspace: Workspace = {
    id,
    name,
    slug:
      keepSlug || !taken.includes(imported.slug)
        ? imported.slug
        : slugify(name, taken, 'workspace', id),
    createdAt: imported.workspace.createdAt,
    updatedAt: imported.workspace.updatedAt,
    pageOrder: pages.map((p) => p.id),
  }
  await db.transaction(
    'rw',
    [db.workspaces, db.pages, db.assets, db.links],
    async () => {
      if (mode === 'replace') {
        await db.pages.where({ workspaceId: id }).delete()
        await db.workspaces.delete(id)
      }
      await db.workspaces.add(workspace)
      await db.pages.bulkAdd(pages)
      for (const a of imported.assets) await putAsset(a)
    },
  )
  await gcAssets()
  return id
}
