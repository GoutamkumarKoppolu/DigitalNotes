import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
} from '@excalidraw/excalidraw'
import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform'
import type {
  ExcalidrawElement,
  FileId,
} from '@excalidraw/excalidraw/element/types'
import type {
  BinaryFileData,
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

/** Scene → our page canvas format: no deleted elements, images referenced by asset path. */
export function toCanvasData(api: ExcalidrawImperativeAPI): CanvasData {
  const appState = api.getAppState()
  const files = api.getFiles()
  const elements = api.getSceneElements()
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
): Promise<{ warnings: string[]; errors: string[] }> {
  const warnings: string[] = []
  const errors: string[] = []
  const center = viewportCenter(api)
  let offset = 0
  for (const file of files) {
    try {
      const { asset, warning } = await processImage(file)
      if (warning) warnings.push(warning)
      await putAsset(asset)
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
  return { warnings, errors }
}
