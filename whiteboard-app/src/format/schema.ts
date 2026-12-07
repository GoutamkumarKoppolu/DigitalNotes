import { z } from 'zod'
import { SLUG_RE } from '../lib/slug'

// Our CSP forbids eval (SEC-09); stop zod probing new Function() for its JIT fast path.
z.config({ jitless: true })

// Portable file format, version 1 (spec §9). Every file read from outside (imports, zips,
// GitHub) passes through these schemas; unknown top-level fields are dropped (SEC-08).

export const FORMAT_VERSION = 1
export const ASSET_PATH_RE = /^assets\/[0-9a-f]{64}\.(webp|png|jpg)$/
export const HASH_RE = /^[0-9a-f]{64}$/

export const IMAGE_MIME = ['image/webp', 'image/png', 'image/jpeg'] as const
export type ImageMime = (typeof IMAGE_MIME)[number]
export const EXT_BY_MIME: Record<ImageMime, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
}

const formatVersion = z
  .number()
  .refine(
    (v) => v <= FORMAT_VERSION,
    'This file was made by a newer version of the app. Update the app to open it.',
  )
  .refine((v) => v === FORMAT_VERSION, 'Unsupported file format version.')

// Excalidraw elements are validated loosely here and normalised by Excalidraw's own
// restoreElements() before use; the fields we rely on are checked strictly.
const element = z.looseObject({
  id: z.string().min(1).max(100),
  type: z.string().min(1).max(40),
  isDeleted: z.boolean().optional(),
})

export const canvasSchema = z.object({
  elements: z.array(element).max(50_000),
  appState: z.object({
    viewBackgroundColor: z.string().max(50).optional(),
    gridSize: z.number().nullable().optional(),
  }),
  files: z.record(
    z.string().regex(HASH_RE),
    z.object({
      asset: z.string().regex(ASSET_PATH_RE),
      mimeType: z.enum(IMAGE_MIME),
    }),
  ),
})
export type CanvasData = z.infer<typeof canvasSchema>

export const pageFileSchema = z.object({
  formatVersion,
  id: z.uuid(),
  title: z.string().max(500),
  tags: z.array(z.string().max(100)).max(100),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  canvas: canvasSchema,
  notes: z.object({ markdown: z.string().max(2_000_000) }),
  ocr: z.record(z.string().regex(HASH_RE), z.string().max(1_000_000)),
  links: z
    .array(z.object({ elementId: z.string().max(100), targetPageId: z.uuid() }))
    .max(10_000),
})
export type PageFile = z.infer<typeof pageFileSchema>

export const workspaceFileSchema = z.object({
  formatVersion,
  id: z.uuid(),
  name: z.string().max(500),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  pages: z
    .array(
      z.object({
        id: z.uuid(),
        slug: z.string().max(60).regex(SLUG_RE),
        title: z.string().max(500),
      }),
    )
    .max(10_000),
})
export type WorkspaceFile = z.infer<typeof workspaceFileSchema>

export const emptyCanvas = (): CanvasData => ({
  elements: [],
  appState: { viewBackgroundColor: '#ffffff', gridSize: null },
  files: {},
})
