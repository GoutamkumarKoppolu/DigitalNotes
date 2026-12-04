import { sha256Hex } from '../lib/hash'
import { SLUG_RE } from '../lib/slug'
import type { Asset, Page, Workspace } from '../storage/db'
import {
  EXT_BY_MIME,
  FORMAT_VERSION,
  pageFileSchema,
  workspaceFileSchema,
  type PageFile,
  type WorkspaceFile,
} from './schema'
import { jsonDepth, stableStringify } from './stableJson'

const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { fatal: true })

export const MAX_JSON_BYTES = 20 * 1024 * 1024
export const MAX_JSON_DEPTH = 64

export class ImportError extends Error {}

export const workspaceDir = (ws: Pick<Workspace, 'slug'>) =>
  `workspaces/${ws.slug}`

export function pageToFile(page: Page): PageFile {
  return {
    formatVersion: FORMAT_VERSION,
    id: page.id,
    title: page.title,
    tags: page.tags,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    canvas: page.canvas,
    notes: { markdown: page.notesMarkdown },
    ocr: page.ocr,
    links: page.links,
  }
}

/**
 * The workspace as repo files (spec §9.1), `{ path: bytes }`. `pages` must be in sidebar order.
 * Same content ⇒ same bytes, so unchanged pages never produce noise commits.
 */
export function workspaceToFiles(
  ws: Workspace,
  pages: Page[],
  assets: Map<string, Asset>,
  previews: Record<string, string> = {},
): Record<string, Uint8Array> {
  const dir = workspaceDir(ws)
  const workspaceFile: WorkspaceFile = {
    formatVersion: FORMAT_VERSION,
    id: ws.id,
    name: ws.name,
    createdAt: ws.createdAt,
    updatedAt: ws.updatedAt,
    pages: pages.map((p) => ({ id: p.id, slug: p.slug, title: p.title })),
  }
  const files: Record<string, Uint8Array> = {
    [`${dir}/workspace.json`]: enc.encode(stableStringify(workspaceFile)),
  }
  for (const page of pages) {
    const pageDir = `${dir}/pages/${page.slug}`
    files[`${pageDir}/page.json`] = enc.encode(
      stableStringify(pageToFile(page)),
    )
    if (previews[page.id])
      files[`${pageDir}/preview.svg`] = enc.encode(previews[page.id])
    for (const [hash, ref] of Object.entries(page.canvas.files)) {
      const asset = assets.get(hash)
      if (!asset)
        throw new Error(`Missing image ${hash} on page "${page.title}"`)
      files[`${pageDir}/${ref.asset}`] = asset.bytes
    }
  }
  return files
}

export function parseJsonFile(bytes: Uint8Array, what: string): unknown {
  if (bytes.length > MAX_JSON_BYTES)
    throw new ImportError(`${what} is too large.`)
  let text: string
  try {
    text = dec.decode(bytes)
  } catch {
    throw new ImportError(`${what} is not valid UTF-8 text.`)
  }
  if (jsonDepth(text) > MAX_JSON_DEPTH)
    throw new ImportError(`${what} is nested too deeply.`)
  try {
    return JSON.parse(text)
  } catch {
    throw new ImportError(`${what} is not valid JSON.`)
  }
}

export function validatePage(data: unknown, what = 'page.json'): PageFile {
  const result = pageFileSchema.safeParse(data)
  if (!result.success)
    throw new ImportError(
      `${what} is not a valid page: ${result.error.issues[0]?.message ?? ''}`,
    )
  return result.data
}

export interface ImportedWorkspace {
  workspace: WorkspaceFile
  slug: string
  pages: (PageFile & { slug: string })[]
  assets: Asset[]
}

/**
 * Read one workspace from repo-layout files (a zip export or, later, a GitHub tree).
 * Everything is validated: paths, schemas, and that each asset's bytes match its hash name.
 */
export async function filesToWorkspace(
  files: Record<string, Uint8Array>,
): Promise<ImportedWorkspace> {
  const wsPaths = Object.keys(files).filter((p) =>
    /^workspaces\/[^/]+\/workspace\.json$/.test(p),
  )
  if (wsPaths.length !== 1)
    throw new ImportError('Expected exactly one workspace in the file.')
  const slug = wsPaths[0].split('/')[1]
  if (!SLUG_RE.test(slug) || slug.length > 60)
    throw new ImportError('Invalid workspace folder name.')
  const dir = `workspaces/${slug}`
  const parsed = workspaceFileSchema.safeParse(
    parseJsonFile(files[wsPaths[0]], 'workspace.json'),
  )
  if (!parsed.success)
    throw new ImportError(
      `workspace.json is not valid: ${parsed.error.issues[0]?.message ?? ''}`,
    )
  const workspace = parsed.data

  const pages: ImportedWorkspace['pages'] = []
  const assets = new Map<string, Asset>()
  for (const entry of workspace.pages) {
    const pageDir = `${dir}/pages/${entry.slug}`
    const bytes = files[`${pageDir}/page.json`]
    if (!bytes)
      throw new ImportError(`Page "${entry.title}" is missing its page.json.`)
    const page = validatePage(
      parseJsonFile(bytes, `${entry.slug}/page.json`),
      `${entry.slug}/page.json`,
    )
    if (page.id !== entry.id)
      throw new ImportError(
        `Page "${entry.title}" does not match workspace.json.`,
      )
    for (const [hash, ref] of Object.entries(page.canvas.files)) {
      if (
        !ref.asset.startsWith(`assets/${hash}.`) ||
        ref.asset !== `assets/${hash}.${EXT_BY_MIME[ref.mimeType]}`
      )
        throw new ImportError(
          `Page "${entry.title}" has an invalid image reference.`,
        )
      const data = files[`${pageDir}/${ref.asset}`]
      if (!data)
        throw new ImportError(
          `Page "${entry.title}" is missing image ${ref.asset}.`,
        )
      if ((await sha256Hex(data)) !== hash)
        throw new ImportError(`Image ${ref.asset} is corrupted.`)
      assets.set(hash, {
        hash,
        mimeType: ref.mimeType,
        bytes: data,
        width: 0,
        height: 0,
        byteSize: data.length,
      })
    }
    pages.push({ ...page, slug: entry.slug })
  }
  return { workspace, slug, pages, assets: [...assets.values()] }
}
