import { exportToSvg, restoreElements } from '@excalidraw/excalidraw'
import { useEffect, useState } from 'react'
import { useApp } from '../../app/store'
import { Modal } from '../../app/ui/Modal'
import { EXT_BY_MIME, type PageFile } from '../../format/schema'
import {
  parseJsonFile,
  validatePage,
  workspaceDir,
} from '../../format/serialize'
import { sha256Hex } from '../../lib/hash'
import { db, type Asset, type Link } from '../../storage/db'
import { putAsset, savePage } from '../../storage/repo'
import { assetToFile } from '../canvas/api'
import { isConnected } from './auth'
import { GitHubError } from './client'
import { diffElements, type PageDiff } from './diff'
import { gh } from './local'
import { listPageHistory, readPageAt } from './sync'

// F-GH-12 (history: list, preview, restore) and F-GH-13 (compare two versions).

type Version = { sha: string; message: string; date: string }
type Loaded = { page: PageFile; assets: Asset[] }

const COLORS = {
  added: '#2f9e44',
  removed: '#e03131',
  changed: '#f08c00',
  same: '#adb5bd',
}

/** Render elements to an SVG image URL (shown in <img>, so nothing in it can run). */
async function render(
  elements: readonly unknown[],
  assets: Asset[],
): Promise<string> {
  const svg = await exportToSvg({
    elements: restoreElements(elements as never, null),
    appState: { exportBackground: true, viewBackgroundColor: '#ffffff' },
    files: Object.fromEntries(assets.map((a) => [a.hash, assetToFile(a)])),
    skipInliningFonts: true,
  })
  return URL.createObjectURL(
    new Blob([svg.outerHTML], { type: 'image/svg+xml' }),
  )
}

export default function HistoryDialog({ onClose }: { onClose: () => void }) {
  const { workspaces, workspaceId, pages, pageId, refresh, notify } = useApp()
  const workspace = workspaces.find((w) => w.id === workspaceId)
  const page = pages.find((p) => p.id === pageId)
  const [link, setLink] = useState<Link | null>(null)
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [preview, setPreview] = useState<{
    sha: string
    url: string
    loaded: Loaded
  } | null>(null)
  const [compare, setCompare] = useState<{
    url: string
    diff: PageDiff
  } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const pageDir =
    workspace && page ? `${workspaceDir(workspace)}/pages/${page.slug}` : ''

  useEffect(() => {
    void (async () => {
      if (!workspaceId || !page) return
      const l = await db.links.get(workspaceId)
      if (!l || !(await isConnected()))
        return setMessage(
          'History comes from GitHub. Save this workspace to GitHub first.',
        )
      setLink(l)
      try {
        setVersions(await listPageHistory(gh, l, `${pageDir}/page.json`))
      } catch (e) {
        setMessage(
          e instanceof GitHubError ? e.message : 'Could not load the history.',
        )
      }
    })()
  }, [workspaceId, page, pageDir])

  async function load(sha: string): Promise<Loaded> {
    if (!link) throw new Error('Not linked')
    const files = await readPageAt(gh, link, sha, pageDir)
    const json = files[`${pageDir}/page.json`]
    if (!json) throw new Error('This version has no page.json.')
    const pageFile = validatePage(parseJsonFile(json, 'page.json'))
    const assets: Asset[] = []
    for (const [hash, ref] of Object.entries(pageFile.canvas.files)) {
      const bytes = files[`${pageDir}/${ref.asset}`]
      if (
        !bytes ||
        ref.asset !== `assets/${hash}.${EXT_BY_MIME[ref.mimeType]}` ||
        (await sha256Hex(bytes)) !== hash
      )
        continue
      assets.push({
        hash,
        mimeType: ref.mimeType,
        bytes,
        width: 0,
        height: 0,
        byteSize: bytes.length,
      })
    }
    return { page: pageFile, assets }
  }

  async function showPreview(sha: string) {
    try {
      const loaded = await load(sha)
      setCompare(null)
      setPreview({
        sha,
        loaded,
        url: await render(loaded.page.canvas.elements, loaded.assets),
      })
    } catch (e) {
      notify(
        e instanceof Error ? e.message : 'Could not load that version.',
        'error',
      )
    }
  }

  async function restore(loaded: Loaded) {
    if (!page) return
    for (const a of loaded.assets) await putAsset(a)
    const p = loaded.page
    await savePage(page.id, {
      canvas: p.canvas,
      notesMarkdown: p.notes.markdown,
      tags: p.tags,
      ocr: p.ocr,
      links: p.links,
    })
    useApp.setState((s) => ({ reloadToken: s.reloadToken + 1 })) // reload the canvas and notes
    await refresh()
    notify('Version restored on this device. Sync to save it to GitHub.')
    onClose()
  }

  async function runCompare() {
    if (picked.length !== 2 || !versions) return
    // Older first, whatever order they were ticked in.
    const [olderSha, newerSha] = [...picked].sort(
      (x, y) =>
        versions.findIndex((v) => v.sha === y) -
        versions.findIndex((v) => v.sha === x),
    )
    const [older, newer] = await Promise.all([load(olderSha), load(newerSha)])
    const before = older.page.canvas.elements as never[]
    const after = newer.page.canvas.elements as never[]
    const diff = diffElements(before, after)
    const tint = (e: { id: string }, color: string) => ({
      ...e,
      strokeColor: color,
      opacity: 100,
    })
    const changed = new Set([...diff.moved, ...diff.edited])
    const added = new Set(diff.added)
    const shown = [
      ...after.map((e: { id: string }) =>
        tint(
          e,
          added.has(e.id)
            ? COLORS.added
            : changed.has(e.id)
              ? COLORS.changed
              : COLORS.same,
        ),
      ),
      ...before
        .filter((e: { id: string }) => diff.removed.includes(e.id))
        .map((e: { id: string }) => tint(e, COLORS.removed)),
    ]
    setPreview(null)
    setCompare({
      diff,
      url: await render(shown, [...older.assets, ...newer.assets]),
    })
  }

  return (
    <Modal title={`History of “${page?.title ?? ''}”`} onClose={onClose}>
      {message && <p role="status">{message}</p>}
      {!message && !versions && <p role="status">Loading history…</p>}
      {versions && (
        <>
          <ul className="history-list" aria-label="Versions">
            {versions.map((v) => (
              <li key={v.sha}>
                <label className="row">
                  <input
                    type="checkbox"
                    aria-label={`Compare ${v.message}`}
                    checked={picked.includes(v.sha)}
                    onChange={(e) =>
                      setPicked((p) =>
                        e.target.checked
                          ? [...p, v.sha].slice(-2)
                          : p.filter((s) => s !== v.sha),
                      )
                    }
                  />
                  <span className="version-message">{v.message}</span>
                  <span className="muted">
                    {v.date ? new Date(v.date).toLocaleString() : ''}
                  </span>
                </label>
                <button
                  onClick={() => void showPreview(v.sha)}
                  aria-label={`Preview ${v.message}`}
                >
                  Preview
                </button>
              </li>
            ))}
          </ul>
          {!versions.length && <p>No saved versions of this page yet.</p>}
          <div className="row">
            <button
              disabled={picked.length !== 2}
              onClick={() => void runCompare()}
            >
              Compare selected
            </button>
          </div>
        </>
      )}
      {preview && (
        <section aria-label="Preview (read-only)">
          <img
            className="history-preview"
            src={preview.url}
            alt="Read-only preview of this version"
          />
          <div className="modal-actions">
            <button
              className="primary"
              onClick={() => void restore(preview.loaded)}
            >
              Restore this version
            </button>
          </div>
        </section>
      )}
      {compare && (
        <section aria-label="Comparison">
          <p role="status" className="diff-summary">
            <span style={{ color: COLORS.added }}>
              {compare.diff.added.length} added
            </span>{' '}
            ·{' '}
            <span style={{ color: COLORS.removed }}>
              {compare.diff.removed.length} removed
            </span>{' '}
            ·{' '}
            <span style={{ color: COLORS.changed }}>
              {compare.diff.moved.length} moved, {compare.diff.edited.length}{' '}
              edited
            </span>
          </p>
          <img
            className="history-preview"
            src={compare.url}
            alt="Changes between the two versions"
          />
        </section>
      )}
      <div className="modal-actions">
        <button onClick={onClose}>Close</button>
      </div>
    </Modal>
  )
}
