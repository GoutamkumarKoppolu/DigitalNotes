import { loadFromBlob, restoreElements } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { BinaryFiles } from '@excalidraw/excalidraw/types'
import {
  canvasSchema,
  emptyCanvas,
  EXT_BY_MIME,
  type CanvasData,
} from '../../format/schema'
import {
  filesToWorkspace,
  ImportError,
  parseJsonFile,
  validatePage,
} from '../../format/serialize'
import { dataURLToBlob } from '../../lib/bytes'
import { db } from '../../storage/db'
import {
  addPage,
  putAsset,
  savePage,
  storeImportedWorkspace,
} from '../../storage/repo'
import { parsePageLink } from '../canvas/links'
import { isImageFile, processImage } from '../media/image'
import { safeUnzip } from './zip'

// F-IO-03, F-IO-05, SEC-08. Everything imported is validated; images are re-encoded.

const ALLOWED_TYPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'line',
  'arrow',
  'text',
  'freedraw',
  'image',
  'frame',
])
const DATA_IMAGE = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/
const nameOf = (file: File) =>
  file.name
    .replace(/\.(excalidraw|json|svg|page\.json)$/i, '')
    .replace(/\.page$/, '') || 'Imported'

export type ImportResult = {
  workspaceId?: string
  pageId?: string
  images?: File[]
  warnings: string[]
}

/** Excalidraw scene → our canvas: re-encode images, drop embeds and unsafe links. */
export async function sceneToCanvas(
  elements: readonly ExcalidrawElement[],
  files: BinaryFiles,
): Promise<CanvasData> {
  const idMap = new Map<
    string,
    { hash: string; mimeType: keyof typeof EXT_BY_MIME }
  >()
  for (const file of Object.values(files)) {
    if (!DATA_IMAGE.test(file.dataURL)) continue // remote URLs are never fetched
    const blob = dataURLToBlob(file.dataURL)
    const { asset } = await processImage(blob)
    await putAsset(asset)
    idMap.set(file.id, { hash: asset.hash, mimeType: asset.mimeType })
  }
  const canvas = emptyCanvas()
  for (const el of restoreElements(elements, null)) {
    if (el.isDeleted || !ALLOWED_TYPES.has(el.type)) continue
    const link =
      el.link && (/^https?:\/\//i.test(el.link) || parsePageLink(el.link))
        ? el.link
        : null
    if (el.type === 'image') {
      const ref = el.fileId ? idMap.get(el.fileId) : undefined
      if (!ref) continue
      canvas.files[ref.hash] = {
        asset: `assets/${ref.hash}.${EXT_BY_MIME[ref.mimeType]}`,
        mimeType: ref.mimeType,
      }
      canvas.elements.push({
        ...el,
        link,
        fileId: ref.hash,
        status: 'saved',
      } as never)
    } else canvas.elements.push({ ...el, link } as never)
  }
  return canvasSchema.parse(canvas)
}

async function importScene(
  file: File,
  workspaceId: string,
): Promise<ImportResult> {
  let scene
  try {
    scene = await loadFromBlob(file, null, null)
  } catch {
    throw new ImportError(`${file.name} is not a drawing this app can open.`)
  }
  const canvas = await sceneToCanvas(scene.elements, scene.files)
  canvas.appState.viewBackgroundColor =
    scene.appState.viewBackgroundColor ?? '#ffffff'
  const page = await addPage(workspaceId, nameOf(file), canvas)
  return { pageId: page.id, warnings: [] }
}

async function importPageJson(
  data: unknown,
  workspaceId: string,
): Promise<ImportResult> {
  const pageFile = validatePage(data)
  const present = new Set(
    (await db.assets.bulkGet(Object.keys(pageFile.canvas.files))).flatMap(
      (a) => (a ? [a.hash] : []),
    ),
  )
  const missing = Object.keys(pageFile.canvas.files).filter(
    (h) => !present.has(h),
  )
  const page = await addPage(workspaceId, pageFile.title, pageFile.canvas)
  await savePage(page.id, {
    notesMarkdown: pageFile.notes.markdown,
    tags: pageFile.tags,
    ocr: pageFile.ocr,
  })
  const warnings = missing.length
    ? [
        `${missing.length} image(s) were not included in this file. Import the workspace zip to bring images along.`,
      ]
    : []
  return { pageId: page.id, warnings }
}

export async function importWorkspaceZip(
  bytes: Uint8Array,
): Promise<ImportResult> {
  const workspaceId = await storeImportedWorkspace(
    await filesToWorkspace(safeUnzip(bytes)),
    'auto',
  )
  return { workspaceId, warnings: [] }
}

/** Route dropped/picked files: images go to the canvas, everything else is imported. */
export async function importFiles(
  files: File[],
  workspaceId: string | undefined,
): Promise<ImportResult[]> {
  const results: ImportResult[] = []
  const images: File[] = []
  for (const file of files) {
    const name = file.name.toLowerCase()
    if (name.endsWith('.zip')) {
      results.push(
        await importWorkspaceZip(new Uint8Array(await file.arrayBuffer())),
      )
      continue
    }
    if (!workspaceId)
      throw new ImportError(
        'Create or open a workspace first, then import pages into it.',
      )
    if (
      name.endsWith('.svg') &&
      (await file.text()).includes('application/vnd.excalidraw+json')
    ) {
      results.push(await importScene(file, workspaceId))
    } else if (isImageFile(file)) {
      images.push(file)
    } else if (name.endsWith('.excalidraw')) {
      results.push(await importScene(file, workspaceId))
    } else if (name.endsWith('.json')) {
      const data = parseJsonFile(
        new Uint8Array(await file.arrayBuffer()),
        file.name,
      )
      const isExcalidraw =
        typeof data === 'object' &&
        data !== null &&
        (data as { type?: unknown }).type === 'excalidraw'
      results.push(
        isExcalidraw
          ? await importScene(file, workspaceId)
          : await importPageJson(data, workspaceId),
      )
    } else {
      throw new ImportError(
        `${file.name}: unsupported file type. Import .zip, .json, .excalidraw, .svg or images.`,
      )
    }
  }
  if (images.length) results.push({ images, warnings: [] })
  return results
}
