import { CaptureUpdateAction } from '@excalidraw/excalidraw'
import type {
  ExcalidrawImageElement,
  FileId,
} from '@excalidraw/excalidraw/element/types'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { db } from '../../storage/db'
import { gcAssets, putAsset, savePage } from '../../storage/repo'
import { assetToFile, sceneOf, toCanvasData } from '../canvas/api'
import { ImageError, processImage } from './image'

// F-MD-06 / P1-09: destructive redaction. The covered pixels are painted over in the stored
// image itself, the result is re-encoded as a new asset, and the original is deleted.

export type ScreenRect = {
  left: number
  top: number
  right: number
  bottom: number
} // client px

export function selectedImage(
  api: ExcalidrawImperativeAPI,
): ExcalidrawImageElement | null {
  const ids = Object.keys(api.getAppState().selectedElementIds)
  if (ids.length !== 1) return null
  const el = api.getSceneElements().find((e) => e.id === ids[0])
  return el?.type === 'image' && el.fileId ? el : null
}

/** Client-pixel rectangle → rectangle in the image's own pixels (handles zoom, scroll, crop). */
export function toImagePixels(
  api: ExcalidrawImperativeAPI,
  el: ExcalidrawImageElement,
  r: ScreenRect,
  natural: { width: number; height: number },
) {
  const s = api.getAppState()
  const toScene = (cx: number, cy: number) => [
    (cx - s.offsetLeft) / s.zoom.value - s.scrollX,
    (cy - s.offsetTop) / s.zoom.value - s.scrollY,
  ]
  const [x1, y1] = toScene(r.left, r.top)
  const [x2, y2] = toScene(r.right, r.bottom)
  const crop = el.crop ?? {
    x: 0,
    y: 0,
    width: natural.width,
    height: natural.height,
  }
  const fx = (x: number) => crop.x + ((x - el.x) / el.width) * crop.width
  const fy = (y: number) => crop.y + ((y - el.y) / el.height) * crop.height
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v))
  const left = clamp(Math.min(fx(x1), fx(x2)), natural.width)
  const right = clamp(Math.max(fx(x1), fx(x2)), natural.width)
  const top = clamp(Math.min(fy(y1), fy(y2)), natural.height)
  const bottom = clamp(Math.max(fy(y1), fy(y2)), natural.height)
  return {
    x: Math.floor(left),
    y: Math.floor(top),
    width: Math.ceil(right - left),
    height: Math.ceil(bottom - top),
  }
}

export async function applyRedaction(
  api: ExcalidrawImperativeAPI,
  pageId: string,
  rect: ScreenRect,
) {
  const el = selectedImage(api)
  if (!el?.fileId) throw new ImageError('Select one image to redact.')
  if (el.angle)
    throw new ImageError(
      'Rotate the image back to straight before redacting it.',
    )
  const old = await db.assets.get(el.fileId)
  if (!old) throw new ImageError('This image is missing from storage.')

  const url = URL.createObjectURL(
    new Blob([old.bytes as BlobPart], { type: old.mimeType }),
  )
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const natural = { width: img.naturalWidth, height: img.naturalHeight }
    const area = toImagePixels(api, el, rect, natural)
    if (area.width < 2 || area.height < 2)
      throw new ImageError('Drag over the part of the image to hide.')
    const canvas = document.createElement('canvas')
    canvas.width = natural.width
    canvas.height = natural.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ImageError('Your browser could not process this image.')
    ctx.drawImage(img, 0, 0)
    ctx.fillStyle = '#000000'
    ctx.fillRect(area.x, area.y, area.width, area.height)
    const png = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    )
    if (!png) throw new ImageError('Your browser could not process this image.')
    const { asset } = await processImage(png) // re-encode + hash, like every other image
    await putAsset(asset)
    api.addFiles([assetToFile(asset)])
    api.updateScene({
      elements: api
        .getSceneElementsIncludingDeleted()
        .map((e) =>
          e.id === el.id
            ? { ...e, fileId: asset.hash as FileId, version: e.version + 1 }
            : e,
        ),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    })
    // Permanent: no undo back to the original pixels, which are deleted below.
    api.history.clear()
    await savePage(pageId, { canvas: toCanvasData(sceneOf(api)) })
    const page = await db.pages.get(pageId)
    // The old image's recognised text may contain exactly what was hidden.
    if (page && old.hash in page.ocr)
      await savePage(pageId, {
        ocr: Object.fromEntries(
          Object.entries(page.ocr).filter(([h]) => h !== old.hash),
        ),
      })
    await gcAssets()
    return asset.hash
  } finally {
    URL.revokeObjectURL(url)
  }
}
