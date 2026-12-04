import type { ImageMime } from '../../format/schema'
import { sha256Hex } from '../../lib/hash'
import type { Asset } from '../../storage/db'

// F-MD-02/03/08, SEC-13: every image is decoded and re-encoded before it is stored or shown,
// which strips EXIF/GPS and any other metadata, then named by the SHA-256 of the new bytes.

export const WARN_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024
const ACCEPTED = /^image\/(png|jpeg|webp|gif|bmp|svg\+xml|avif)$/

export class ImageError extends Error {}

export const isImageFile = (f: Blob) => ACCEPTED.test(f.type)

export async function processImage(
  file: Blob,
): Promise<{ asset: Asset; warning?: string }> {
  if (!isImageFile(file))
    throw new ImageError('This file type is not a supported image.')
  if (file.size > MAX_IMAGE_BYTES)
    throw new ImageError('This image is larger than 50 MB and cannot be added.')

  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    // Hostile SVGs can stall decoding forever; always end in "could not be read" instead.
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new ImageError('This image could not be read.'))
      const timer = setTimeout(fail, 10_000)
      img.onload = () => {
        clearTimeout(timer)
        resolve()
      }
      img.onerror = () => {
        clearTimeout(timer)
        fail()
      }
      img.src = url
    })
    const width = img.naturalWidth || 800
    const height = img.naturalHeight || 600
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ImageError('Your browser could not process this image.')
    ctx.drawImage(img, 0, 0, width, height)
    // Safari cannot encode WebP and silently returns PNG: still re-encoded, still metadata-free.
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      try {
        canvas.toBlob(resolve, 'image/webp', 0.9)
      } catch {
        // e.g. SVGs with <foreignObject> taint the canvas: we cannot re-encode them safely.
        reject(
          new ImageError(
            'This image contains embedded content that cannot be safely converted, so it was not added.',
          ),
        )
      }
    })
    if (!blob)
      throw new ImageError('Your browser could not process this image.')
    const mimeType: ImageMime =
      blob.type === 'image/webp' ? 'image/webp' : 'image/png'
    if (blob.size > MAX_IMAGE_BYTES)
      throw new ImageError(
        'This image is larger than 50 MB after compression and cannot be added.',
      )
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const asset: Asset = {
      hash: await sha256Hex(bytes),
      mimeType,
      bytes,
      width,
      height,
      byteSize: bytes.length,
    }
    const warning =
      bytes.length > WARN_IMAGE_BYTES
        ? `This image is ${(bytes.length / 1024 / 1024).toFixed(1)} MB. Large images make syncing slower.`
        : undefined
    return { asset, warning }
  } finally {
    URL.revokeObjectURL(url)
  }
}
