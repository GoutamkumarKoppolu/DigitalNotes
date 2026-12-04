import { exportToSvg, restoreElements } from '@excalidraw/excalidraw'
import { db, type Page } from '../../storage/db'
import { listPages } from '../../storage/repo'
import { getToken } from './auth'
import { createGitHub } from './client'
import type { LocalWorkspace } from './sync'

export const gh = createGitHub(getToken)

/**
 * preview.svg thumbnails for the repo README (F-GH-08). Images are left out so previews stay
 * small (images are already stored once in assets/); fonts are not inlined (CSP, see DECISIONS).
 */
async function previewSvg(page: Page): Promise<string | null> {
  const elements = restoreElements(page.canvas.elements as never, null).filter(
    (e) => !e.isDeleted && e.type !== 'image',
  )
  if (!elements.length) return null
  const svg = await exportToSvg({
    elements,
    appState: {
      viewBackgroundColor:
        page.canvas.appState.viewBackgroundColor ?? '#ffffff',
      exportBackground: true,
    },
    files: {},
    skipInliningFonts: true,
  })
  return svg.outerHTML
}

export async function loadLocalWorkspace(
  workspaceId: string,
): Promise<LocalWorkspace> {
  const workspace = await db.workspaces.get(workspaceId)
  if (!workspace) throw new Error('Workspace not found')
  const pages = await listPages(workspaceId)
  const hashes = [...new Set(pages.flatMap((p) => Object.keys(p.canvas.files)))]
  const assets = new Map(
    (await db.assets.bulkGet(hashes)).flatMap((a) =>
      a ? [[a.hash, a] as const] : [],
    ),
  )
  const previews: Record<string, string> = {}
  for (const page of pages) {
    const svg = await previewSvg(page)
    if (svg) previews[page.id] = svg
  }
  return { workspace, pages, assets, previews }
}
