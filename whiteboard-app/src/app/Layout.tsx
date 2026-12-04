import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { getCanvasApi, insertImages } from '../features/canvas/api'
import { importFiles } from '../features/io/importers'
import NotesPanel from '../features/notes/NotesPanel'
import { Sidebar } from '../features/workspaces/Sidebar'
import { useWorkspaceLock } from '../features/workspaces/useWorkspaceLock'
import * as repo from '../storage/repo'
import { Shortcuts } from './Shortcuts'
import { useApp } from './store'
import { TopBar } from './TopBar'
import { Notice } from './ui/Notice'

const Canvas = lazy(() => import('../features/canvas/Canvas'))
// GitHub is optional: its code loads only when the user opens one of these (spec §3 principle 8).
const SyncDialog = lazy(() => import('../features/github/SyncDialog'))
const OpenDialog = lazy(() => import('../features/github/OpenDialog'))

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

export function Layout() {
  const {
    pages,
    pageId,
    workspaceId,
    notesOpen,
    toggleNotes,
    openPage,
    refresh,
    openWorkspace,
    notify,
    pendingGitHub,
    clearPendingGitHub,
  } = useApp()
  const { readOnly, epoch, takeOver } = useWorkspaceLock(workspaceId)
  // Back from GitHub's login page: start with the dialog the user came from.
  const [dialog, setDialog] = useState<'shortcuts' | 'github' | 'open' | null>(
    () =>
      pendingGitHub ? (pendingGitHub === 'open' ? 'open' : 'github') : null,
  )

  useEffect(() => {
    if (pendingGitHub) clearPendingGitHub()
  }, [pendingGitHub, clearPendingGitHub])
  const page = pages.find((p) => p.id === pageId)

  const onFiles = useCallback(
    async (files: File[]) => {
      try {
        for (const result of await importFiles(files, workspaceId)) {
          result.warnings.forEach((w) => notify(w))
          if (result.images) {
            const api = getCanvasApi()
            if (!api) continue
            const { warnings, errors } = await insertImages(api, result.images)
            if (errors.length) notify(errors.join(' '), 'error')
            else if (warnings.length) notify(warnings.join(' '))
          }
          if (result.workspaceId) {
            await refresh()
            await openWorkspace(result.workspaceId)
            notify('Workspace imported.')
          }
          if (result.pageId) {
            await refresh()
            openPage(result.pageId)
          }
        }
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Import failed.', 'error')
      }
    },
    [workspaceId, notify, refresh, openWorkspace, openPage],
  )

  // <details> menus: close after choosing an item, on a click outside, and on Escape.
  useEffect(() => {
    const close = (keep?: Element | null) =>
      document
        .querySelectorAll('details.menu[open]')
        .forEach((d) => d !== keep && d.removeAttribute('open'))
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element
      const menu = target.closest('details.menu')
      close(menu && !target.closest('.menu-items button') ? menu : null)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  // App shortcuts (spec §13.2). Capture phase so `?` opens ours rather than Excalidraw's help.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      const index = pages.findIndex((p) => p.id === pageId)
      if (e.key === '?' && !mod && !isTyping(e.target)) {
        e.preventDefault()
        e.stopPropagation()
        setDialog('shortcuts')
      } else if (
        mod &&
        e.altKey &&
        e.code === 'KeyN' &&
        workspaceId &&
        !readOnly
      ) {
        e.preventDefault()
        void repo.addPage(workspaceId).then(async (p) => {
          await refresh()
          openPage(p.id)
        })
      } else if (
        mod &&
        e.altKey &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault()
        const next = pages[index + (e.key === 'ArrowUp' ? -1 : 1)]
        if (next) openPage(next.id)
      } else if (mod && e.key === '\\') {
        e.preventDefault()
        toggleNotes()
      } else if (mod && e.shiftKey && e.code === 'KeyS') {
        e.preventDefault()
        setDialog('github')
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pages, pageId, workspaceId, readOnly, refresh, openPage, toggleNotes])

  return (
    <div className="layout">
      <Sidebar
        readOnly={readOnly}
        onSaveToGitHub={() => setDialog('github')}
        onOpenFromGitHub={() => setDialog('open')}
      />
      <main className="main">
        <TopBar
          readOnly={readOnly}
          onFiles={(f) => void onFiles(f)}
          onSaveToGitHub={() => setDialog('github')}
          onShortcuts={() => setDialog('shortcuts')}
        />
        {readOnly && (
          <div className="banner" role="alert">
            This workspace is open in another tab, so this tab is read-only.
            <button onClick={takeOver}>Edit here instead</button>
          </div>
        )}
        <div className="workarea">
          {page ? (
            <Suspense
              fallback={<div className="canvas loading">Loading canvas…</div>}
            >
              <Canvas
                key={`${page.id}:${epoch}`}
                pageId={page.id}
                title={page.title}
                readOnly={readOnly}
                onFiles={(f) => void onFiles(f)}
              />
            </Suspense>
          ) : (
            <div className="canvas empty">
              This workspace has no pages. Use “+ Add page” to start.
            </div>
          )}
          {page && notesOpen && (
            <NotesPanel
              key={`${page.id}:${epoch}`}
              pageId={page.id}
              readOnly={readOnly}
            />
          )}
        </div>
      </main>
      <Notice />
      {dialog === 'shortcuts' && <Shortcuts onClose={() => setDialog(null)} />}
      <Suspense fallback={null}>
        {dialog === 'github' && <SyncDialog onClose={() => setDialog(null)} />}
        {dialog === 'open' && (
          <OpenDialog
            onClose={() => setDialog(null)}
            onOpened={async (id) => {
              setDialog(null)
              await refresh()
              await openWorkspace(id)
            }}
          />
        )}
      </Suspense>
    </div>
  )
}
