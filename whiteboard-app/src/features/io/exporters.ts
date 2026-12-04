import { exportToBlob, exportToSvg } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { zipSync } from 'fflate'
import { pageToFile, workspaceToFiles } from '../../format/serialize'
import { stableStringify } from '../../format/stableJson'
import { download } from '../../lib/bytes'
import { db, type Page } from '../../storage/db'
import { listPages } from '../../storage/repo'

// F-IO-01, F-IO-02.

const scene = (api: ExcalidrawImperativeAPI) => ({
  elements: api.getSceneElements(),
  appState: { ...api.getAppState(), exportBackground: true },
  files: api.getFiles(),
})

export async function exportPng(api: ExcalidrawImperativeAPI, name: string) {
  const blob = await exportToBlob({
    ...scene(api),
    mimeType: 'image/png',
    getDimensions: (width: number, height: number) => ({
      width: width * 2,
      height: height * 2,
      scale: 2,
    }),
  })
  download(blob, `${name}.png`)
}

/** SVG with the scene embedded, so it can be imported back as editable shapes. */
export async function pageSvg(
  api: ExcalidrawImperativeAPI,
  embedScene: boolean,
) {
  const s = scene(api)
  const svg = await exportToSvg({
    ...s,
    appState: { ...s.appState, exportEmbedScene: embedScene },
    // Excalidraw's font subsetter needs eval(), which our CSP forbids; reference fonts by name.
    skipInliningFonts: true,
  })
  return svg.outerHTML
}

export async function exportSvg(api: ExcalidrawImperativeAPI, name: string) {
  download(
    new Blob([await pageSvg(api, true)], { type: 'image/svg+xml' }),
    `${name}.svg`,
  )
}

export function exportPageJson(page: Page) {
  download(
    new Blob([stableStringify(pageToFile(page))], { type: 'application/json' }),
    `${page.slug}.page.json`,
  )
}

// Fixed timestamps keep the zip itself deterministic, not just the files inside it.
const ZIP_DATE = new Date('2000-01-01T00:00:00Z')

export async function workspaceZip(
  workspaceId: string,
): Promise<{ bytes: Uint8Array; name: string }> {
  const ws = await db.workspaces.get(workspaceId)
  if (!ws) throw new Error('Workspace not found')
  const pages = await listPages(workspaceId)
  const hashes = [...new Set(pages.flatMap((p) => Object.keys(p.canvas.files)))]
  const assets = new Map(
    (await db.assets.bulkGet(hashes)).flatMap((a) =>
      a ? [[a.hash, a] as const] : [],
    ),
  )
  const files = workspaceToFiles(ws, pages, assets)
  const entries = Object.fromEntries(
    Object.entries(files).map(([p, b]) => [
      p,
      [b, { mtime: ZIP_DATE }] as const,
    ]),
  )
  return {
    bytes: zipSync(entries as never, { level: 6 }),
    name: `${ws.slug}.zip`,
  }
}

export async function exportWorkspaceZip(workspaceId: string) {
  const { bytes, name } = await workspaceZip(workspaceId)
  download(new Blob([bytes as BlobPart], { type: 'application/zip' }), name)
}
