import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  newElementWith,
} from '@excalidraw/excalidraw'
import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform'
import type {
  ExcalidrawElement,
  FileId,
} from '@excalidraw/excalidraw/element/types'
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  DataURL,
  ExcalidrawImperativeAPI,
} from '@excalidraw/excalidraw/types'
import {
  HASH_RE,
  type CanvasData,
  EXT_BY_MIME,
  type ImageMime,
} from '../../format/schema'
import { bytesToDataURL } from '../../lib/bytes'
import type { Asset } from '../../storage/db'
import { putAsset } from '../../storage/repo'
import { processImage } from '../media/image'
import { autoLayout, type LayoutElement } from './layout'

// The mounted canvas's imperative API, shared with the top bar (export, sticky notes) and tests.
let current: ExcalidrawImperativeAPI | null = null
export const setCanvasApi = (api: ExcalidrawImperativeAPI | null) =>
  (current = api)
export const getCanvasApi = () => current

export const assetToFile = (a: Asset): BinaryFileData => ({
  id: a.hash as FileId,
  mimeType: a.mimeType,
  dataURL: bytesToDataURL(a.bytes, a.mimeType) as DataURL,
  created: Date.now(),
})

/** A snapshot of what the canvas shows, as Excalidraw's onChange reports it. */
export interface Scene {
  elements: readonly ExcalidrawElement[]
  appState: AppState
  files: BinaryFiles
}

export const sceneOf = (api: ExcalidrawImperativeAPI): Scene => ({
  elements: api.getSceneElementsIncludingDeleted(),
  appState: api.getAppState(),
  files: api.getFiles(),
})

/** Scene → our page canvas format: no deleted elements, images referenced by asset path. */
export function toCanvasData(scene: Scene): CanvasData {
  const { appState, files } = scene
  const elements = scene.elements.filter((e) => !e.isDeleted)
  const refs: CanvasData['files'] = {}
  for (const el of elements) {
    if (el.type !== 'image' || !el.fileId || !HASH_RE.test(el.fileId)) continue
    const mimeType = files[el.fileId]?.mimeType as ImageMime | undefined
    if (mimeType && mimeType in EXT_BY_MIME)
      refs[el.fileId] = {
        asset: `assets/${el.fileId}.${EXT_BY_MIME[mimeType]}`,
        mimeType,
      }
  }
  return {
    elements: elements as unknown as CanvasData['elements'],
    appState: {
      viewBackgroundColor: appState.viewBackgroundColor,
      gridSize: appState.gridModeEnabled ? appState.gridSize : null,
    },
    files: refs,
  }
}

/** Where to drop new things: the middle of the visible canvas. */
function viewportCenter(api: ExcalidrawImperativeAPI) {
  const { scrollX, scrollY, zoom, width, height } = api.getAppState()
  return {
    x: width / 2 / zoom.value - scrollX,
    y: height / 2 / zoom.value - scrollY,
  }
}

/**
 * Excalidraw's editor expects a line/arrow's first point at [0, 0], but skeleton arrows with
 * bindings come out offset ("Linear element is not normalized"). Move the offset into x/y.
 */
export function normalizeLinear<T extends ExcalidrawElement>(el: T): T {
  if (!('points' in el) || !el.points.length) return el
  const [dx, dy] = el.points[0]
  if (dx === 0 && dy === 0) return el
  return {
    ...el,
    x: el.x + dx,
    y: el.y + dy,
    points: el.points.map(([x, y]) => [x - dx, y - dy]),
  }
}

export function addSkeletons(
  api: ExcalidrawImperativeAPI,
  skeletons: ExcalidrawElementSkeleton[],
) {
  const elements = convertToExcalidrawElements(skeletons, {
    regenerateIds: true,
  }).map(normalizeLinear)
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...elements],
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  return elements
}

export function addStickyNote(api: ExcalidrawImperativeAPI, text = 'Note') {
  const { x, y } = viewportCenter(api)
  return addSkeletons(api, [
    {
      type: 'rectangle',
      x: x - 90,
      y: y - 70,
      width: 180,
      height: 140,
      backgroundColor: '#ffec99',
      fillStyle: 'solid',
      strokeColor: '#1e1e1e',
      roughness: 0,
      label: { text, fontSize: 20 },
    },
  ])
}

/**
 * Insert images through our pipeline only (F-MD-01..03, F-MD-08): re-encode, hash, store, show.
 * Returns user-facing warnings/errors instead of throwing so one bad file doesn't stop the rest.
 */
export async function insertImages(
  api: ExcalidrawImperativeAPI,
  files: File[],
): Promise<{ warnings: string[]; errors: string[]; hashes: string[] }> {
  const warnings: string[] = []
  const errors: string[] = []
  const hashes: string[] = []
  const center = viewportCenter(api)
  let offset = 0
  for (const file of files) {
    try {
      const { asset, warning } = await processImage(file)
      if (warning) warnings.push(warning)
      await putAsset(asset)
      hashes.push(asset.hash)
      api.addFiles([assetToFile(asset)])
      const scale = Math.min(1, 600 / Math.max(asset.width, asset.height))
      const width = asset.width * scale
      const height = asset.height * scale
      addSkeletons(api, [
        {
          type: 'image',
          fileId: asset.hash as FileId,
          x: center.x - width / 2 + offset,
          y: center.y - height / 2 + offset,
          width,
          height,
        },
      ])
      offset += 24
    } catch (e) {
      errors.push(
        `${file.name || 'Image'}: ${e instanceof Error ? e.message : 'could not be added.'}`,
      )
    }
  }
  return { warnings, errors, hashes }
}

/** Put a copy of a library item (built-in shape) in the middle of the view, selected. */
export function insertLibraryItem(
  api: ExcalidrawImperativeAPI,
  item: { elements: readonly ExcalidrawElement[] },
) {
  const ids = new Map(item.elements.map((e) => [e.id, crypto.randomUUID()]))
  const groups = new Map<string, string>()
  const groupId = (g: string) =>
    groups.get(g) ??
    (groups.set(g, crypto.randomUUID()), groups.get(g) as string)
  const minX = Math.min(...item.elements.map((e) => e.x))
  const minY = Math.min(...item.elements.map((e) => e.y))
  const maxX = Math.max(...item.elements.map((e) => e.x + e.width))
  const maxY = Math.max(...item.elements.map((e) => e.y + e.height))
  const center = viewportCenter(api)
  const dx = center.x - (minX + maxX) / 2
  const dy = center.y - (minY + maxY) / 2
  const copies = item.elements.map((e) => ({
    ...e,
    id: ids.get(e.id) as string,
    x: e.x + dx,
    y: e.y + dy,
    seed: Math.floor(Math.random() * 2 ** 31),
    groupIds: e.groupIds.map(groupId),
    ...('containerId' in e && e.containerId
      ? { containerId: ids.get(e.containerId) ?? null }
      : {}),
    boundElements:
      e.boundElements?.map((b) => ({ ...b, id: ids.get(b.id) ?? b.id })) ??
      null,
  })) as ExcalidrawElement[]
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...copies],
    appState: {
      selectedElementIds: Object.fromEntries(copies.map((c) => [c.id, true])),
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  return copies
}

/** F-DG-03: Excalidraw's own Mermaid → editable diagram dialog. */
export const openMermaid = (api: ExcalidrawImperativeAPI) =>
  api.updateScene({ appState: { openDialog: { name: 'ttd', tab: 'mermaid' } } })

// shortcut: Excalidraw 0.18 reads the dialog's starting text from this localStorage key
// (EDITOR_LS_KEYS.MERMAID_TO_EXCALIDRAW); the cheat-sheet E2E test fails if an upgrade renames it.
const MERMAID_TEXT_KEY = 'mermaid-to-excalidraw'

/** Open the Mermaid dialog with an example already typed in, so its live preview shows it. */
export function openMermaidWith(api: ExcalidrawImperativeAPI, text: string) {
  try {
    localStorage.setItem(MERMAID_TEXT_KEY, JSON.stringify(text))
  } catch {
    // Storage blocked: the dialog still opens, with its own default text.
  }
  openMermaid(api)
}

/** Add a library file (served from our own origin) to the Library panel and show it. */
export const addLibrary = (api: ExcalidrawImperativeAPI, file: Blob) =>
  api.updateLibrary({
    libraryItems: file,
    merge: true,
    openLibraryMenu: true,
    defaultStatus: 'published',
  })

/** F-DG-04: tidy the selection (or the whole page) as one undoable step. */
export function applyAutoLayout(
  api: ExcalidrawImperativeAPI,
  direction: 'TB' | 'LR',
) {
  const selected = new Set(Object.keys(api.getAppState().selectedElementIds))
  const before = api.getSceneElementsIncludingDeleted()
  const laidOut = autoLayout(
    before as unknown as LayoutElement[],
    selected,
    direction,
  )
  // newElementWith bumps each moved element's version: Excalidraw's undo history and our
  // autosave both detect changes by version, so a plain object copy would be invisible to them.
  const elements = before.map((el, i) => {
    const next = laidOut[i]
    const moved =
      next.x !== el.x ||
      next.y !== el.y ||
      next.points !== ('points' in el ? el.points : undefined)
    if (!moved) return el
    const { x, y, width, height, points } = next
    return newElementWith(
      el,
      (points ? { x, y, width, height, points } : { x, y }) as never,
    )
  })
  api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
  api.scrollToContent(undefined, {
    fitToViewport: true,
    viewportZoomFactor: 0.9,
  })
}

/** Select an element and bring it into view (search results). */
export function focusElement(api: ExcalidrawImperativeAPI, id: string) {
  const target = api.getSceneElements().find((e) => e.id === id)
  if (!target) return
  api.updateScene({ appState: { selectedElementIds: { [id]: true } } })
  api.scrollToContent([target], {
    fitToViewport: true,
    viewportZoomFactor: 0.4,
    animate: true,
  })
}

/** F-WS-05: make the selected shapes/text link to another page. Returns how many were linked. */
export function linkSelectionTo(api: ExcalidrawImperativeAPI, link: string) {
  const selected = new Set(Object.keys(api.getAppState().selectedElementIds))
  if (!selected.size) return 0
  api.updateScene({
    elements: api
      .getSceneElementsIncludingDeleted()
      .map((e) => (selected.has(e.id) ? newElementWith(e, { link }) : e)),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  return selected.size
}
