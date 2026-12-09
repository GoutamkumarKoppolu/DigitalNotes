import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  addStickyNote,
  applyAutoLayout,
  focusElement,
  getCanvasApi,
  insertImages,
  insertLibraryItem,
  linkSelectionTo,
  openMermaid,
  openMermaidWith,
} from '../features/canvas/api'
import { pageLink } from '../features/canvas/links'
import { builtinLibrary } from '../features/canvas/shapes'
import {
  exportExcalidraw,
  exportPdf,
  exportPng,
  exportSvg,
  exportWorkspaceZip,
} from '../features/io/exporters'
import {
  cancel as cancelOcr,
  recognize,
  recognizePage,
} from '../features/media/ocr'
import { selectedImage } from '../features/media/redact'
import { RedactOverlay } from '../features/media/RedactOverlay'
import type { SearchResult } from '../features/search/search'
import { CommandPalette, type Command } from './CommandPalette'
import { CommunityLibraries } from './CommunityLibraries'
import { MermaidGuide } from './MermaidGuide'
import { PagePicker } from './PagePicker'
import { Presentation } from './Presentation'
import { SearchDialog } from './SearchDialog'
import { TemplatePicker } from './TemplatePicker'
import { importFiles } from '../features/io/importers'
import NotesPanel from '../features/notes/NotesPanel'
import { Sidebar } from '../features/workspaces/Sidebar'
import { useWorkspaceLock } from '../features/workspaces/useWorkspaceLock'
import { db } from '../storage/db'
import * as repo from '../storage/repo'
import { Privacy } from './Privacy'
import { Shortcuts } from './Shortcuts'
import { useApp } from './store'
import { TopBar } from './TopBar'
import { Notice } from './ui/Notice'

const Canvas = lazy(() => import('../features/canvas/Canvas'))
// GitHub is optional: its code loads only when the user opens one of these (spec §3 principle 8).
const SyncDialog = lazy(() => import('../features/github/SyncDialog'))
const OpenDialog = lazy(() => import('../features/github/OpenDialog'))
const HistoryDialog = lazy(() => import('../features/github/HistoryDialog'))
const DisconnectDialog = lazy(
  () => import('../features/github/DisconnectDialog'),
)

/** Top bar's Connect GitHub: straight to GitHub's sign-in, back to the Save to GitHub dialog. */
async function connectGitHub() {
  const { connect } = await import('../features/github/auth')
  await db.settings.put({ key: 'githubPending', value: 'sync' })
  connect()
}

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
    reloadToken,
    saveFailed,
    sidebarOpen,
    setSidebarOpen,
  } = useApp()
  const { readOnly, epoch, takeOver } = useWorkspaceLock(workspaceId)
  // Back from GitHub's login page: start with the dialog the user came from.
  const [dialog, setDialog] = useState<
    | 'shortcuts'
    | 'privacy'
    | 'github'
    | 'open'
    | 'palette'
    | 'search'
    | 'templates'
    | 'link'
    | 'history'
    | 'libraries'
    | 'mermaid-guide'
    | 'disconnect'
    | null
  >(() =>
    pendingGitHub ? (pendingGitHub === 'open' ? 'open' : 'github') : null,
  )

  useEffect(() => {
    if (pendingGitHub) clearPendingGitHub()
  }, [pendingGitHub, clearPendingGitHub])
  const page = pages.find((p) => p.id === pageId)
  const [redacting, setRedacting] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const startRedact = useCallback(() => {
    const api = getCanvasApi()
    if (api && selectedImage(api)) setRedacting(true)
    else notify('Select one image first, then choose Redact.', 'error')
  }, [notify])

  const newPageFromTemplate = useCallback(
    async (templateId: string, name: string) => {
      if (!workspaceId) return
      const created = await repo.addPage(
        workspaceId,
        templateId === 'blank' ? 'Untitled' : name,
      )
      useApp.getState().setPendingCanvas({ pageId: created.id, templateId })
      await refresh()
      openPage(created.id)
    },
    [workspaceId, refresh, openPage],
  )

  const openResult = useCallback(
    (r: SearchResult) => {
      const api = getCanvasApi()
      if (r.pageId === pageId && api) {
        if (r.elementId) focusElement(api, r.elementId)
        return
      }
      useApp
        .getState()
        .setPendingCanvas({ pageId: r.pageId, elementId: r.elementId })
      openPage(r.pageId)
    },
    [pageId, openPage],
  )

  // F-PR-02: everything reachable by name, including every built-in shape.
  const commands = useMemo<Command[]>(() => {
    const withApi =
      (fn: (api: NonNullable<ReturnType<typeof getCanvasApi>>) => unknown) =>
      async () => {
        const api = getCanvasApi()
        if (!api) return
        try {
          await fn(api)
        } catch (e) {
          notify(
            e instanceof Error ? e.message : 'Something went wrong.',
            'error',
          )
        }
      }
    const name = page?.slug ?? 'page'
    const list: Command[] = [
      {
        id: 'new-page',
        label: 'New page',
        run: () => newPageFromTemplate('blank', 'Untitled'),
      },
      {
        id: 'new-from-template',
        label: 'New page from template…',
        run: () => setDialog('templates'),
      },
      {
        id: 'search',
        label: 'Search all pages',
        run: () => setDialog('search'),
      },
      {
        id: 'sticky',
        label: 'Insert sticky note',
        run: withApi((api) => addStickyNote(api)),
      },
      {
        id: 'mermaid',
        label: 'Insert Mermaid diagram',
        run: withApi(openMermaid),
      },
      {
        id: 'mermaid-guide',
        label: 'Mermaid cheat sheet (examples)',
        run: () => setDialog('mermaid-guide'),
      },
      {
        id: 'libraries',
        label: 'Browse community libraries',
        run: () => setDialog('libraries'),
      },
      {
        id: 'layout-tb',
        label: 'Auto-layout: top-down',
        run: withApi((api) => applyAutoLayout(api, 'TB')),
      },
      {
        id: 'layout-lr',
        label: 'Auto-layout: left-right',
        run: withApi((api) => applyAutoLayout(api, 'LR')),
      },
      {
        id: 'ocr',
        label: 'Recognise text in images on this page',
        run: () => (pageId ? recognizePage(pageId) : undefined),
      },
      {
        id: 'redact',
        label: 'Redact part of the selected image',
        run: startRedact,
      },
      {
        id: 'history',
        label: 'Page history (from GitHub)…',
        run: () => setDialog('history'),
      },
      {
        id: 'present',
        label: 'Present (frames as slides)',
        run: () => setPresenting(true),
      },
      {
        id: 'link',
        label: 'Link selection to a page…',
        run: () => setDialog('link'),
      },
      {
        id: 'laser',
        label: 'Laser pointer',
        run: withApi((api) => api.setActiveTool({ type: 'laser' })),
      },
      { id: 'notes', label: 'Toggle notes panel', run: toggleNotes },
      {
        id: 'theme',
        label: 'Toggle dark mode',
        run: () =>
          useApp
            .getState()
            .setTheme(useApp.getState().theme === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'png',
        label: 'Export page as PNG',
        run: withApi((api) => exportPng(api, name)),
      },
      {
        id: 'svg',
        label: 'Export page as SVG',
        run: withApi((api) => exportSvg(api, name)),
      },
      {
        id: 'excalidraw',
        label: 'Export page as .excalidraw',
        run: withApi((api) => exportExcalidraw(api, name)),
      },
      {
        id: 'pdf-page',
        label: 'Export page as PDF',
        run: withApi(() =>
          workspaceId && pageId ? exportPdf(workspaceId, pageId) : undefined,
        ),
      },
      {
        id: 'pdf-all',
        label: 'Export all pages as PDF',
        run: withApi(() => (workspaceId ? exportPdf(workspaceId) : undefined)),
      },
      {
        id: 'zip',
        label: 'Export workspace as .zip',
        run: withApi(() =>
          workspaceId ? exportWorkspaceZip(workspaceId) : undefined,
        ),
      },
      { id: 'github', label: 'Save to GitHub', run: () => setDialog('github') },
      {
        id: 'open-github',
        label: 'Open from GitHub',
        run: () => setDialog('open'),
      },
      {
        id: 'shortcuts',
        label: 'Keyboard shortcuts',
        run: () => setDialog('shortcuts'),
      },
      { id: 'privacy', label: 'Privacy', run: () => setDialog('privacy') },
    ]
    for (const item of builtinLibrary()) {
      const [category, shape] = (item.name ?? '').split(': ')
      list.push({
        id: `shape-${item.id}`,
        label: `Insert ${shape} (${category})`,
        run: withApi((api) => insertLibraryItem(api, item)),
      })
    }
    return readOnly
      ? list.filter(
          (c) =>
            !/^(new|sticky|mermaid|layout|shape|redact|ocr|link)/.test(c.id),
        )
      : list
  }, [
    page?.slug,
    pageId,
    workspaceId,
    readOnly,
    newPageFromTemplate,
    toggleNotes,
    notify,
    startRedact,
  ])

  const onFiles = useCallback(
    async (files: File[]) => {
      try {
        for (const result of await importFiles(files, workspaceId)) {
          result.warnings.forEach((w) => notify(w))
          if (result.images) {
            const api = getCanvasApi()
            if (!api) continue
            const { warnings, errors, hashes } = await insertImages(
              api,
              result.images,
            )
            if (pageId && hashes.length) recognize(pageId, hashes) // make image text searchable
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
    [workspaceId, pageId, notify, refresh, openWorkspace, openPage],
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
      } else if (mod && !e.shiftKey && !e.altKey && e.code === 'KeyK') {
        e.preventDefault()
        e.stopPropagation() // ours, not Excalidraw's link shortcut (DECISIONS)
        setDialog('palette')
      } else if (mod && e.shiftKey && e.code === 'KeyF') {
        e.preventDefault()
        setDialog('search')
      } else if (mod && e.shiftKey && e.code === 'KeyS') {
        e.preventDefault()
        setDialog('github')
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pages, pageId, workspaceId, readOnly, refresh, openPage, toggleNotes])

  return (
    <div
      className={[
        'layout',
        presenting && 'presenting',
        !sidebarOpen && 'sidebar-closed',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {sidebarOpen && (
        <div
          className="drawer-backdrop"
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <Sidebar
        readOnly={readOnly}
        onSaveToGitHub={() => setDialog('github')}
        onOpenFromGitHub={() => setDialog('open')}
        onNewFromTemplate={() => setDialog('templates')}
      />
      <main className="main">
        <TopBar
          readOnly={readOnly}
          onFiles={(f) => void onFiles(f)}
          onSaveToGitHub={() => setDialog('github')}
          onConnectGitHub={() => void connectGitHub()}
          onDisconnectGitHub={() => setDialog('disconnect')}
          onShortcuts={() => setDialog('shortcuts')}
          onPrivacy={() => setDialog('privacy')}
          onSearch={() => setDialog('search')}
          onCommands={() => setDialog('palette')}
          onRedact={startRedact}
          onHistory={() => setDialog('history')}
          onPresent={() => setPresenting(true)}
          onMermaidGuide={() => setDialog('mermaid-guide')}
          onLibraries={() => setDialog('libraries')}
        />
        {readOnly && (
          <div className="banner" role="alert">
            This workspace is open in another tab, so this tab is read-only.
            <button onClick={takeOver}>Edit here instead</button>
          </div>
        )}
        {saveFailed && (
          <div className="banner" role="alert">
            This browser couldn’t save your latest changes; its storage is
            probably full. They are still on screen. “Download this page” keeps
            them; the zip and GitHub hold what was saved before.
            <button
              onClick={() =>
                void commands.find((c) => c.id === 'excalidraw')?.run()
              }
            >
              Download this page
            </button>
            <button
              onClick={() => void commands.find((c) => c.id === 'zip')?.run()}
            >
              Export workspace (.zip)
            </button>
            <button onClick={() => setDialog('github')}>Save to GitHub</button>
          </div>
        )}
        <div className="workarea">
          {page ? (
            <Suspense
              fallback={<div className="canvas loading">Loading canvas…</div>}
            >
              <Canvas
                key={`${page.id}:${epoch}:${reloadToken}`}
                pageId={page.id}
                title={page.title}
                readOnly={readOnly}
                presenting={presenting}
                onFiles={(f) => void onFiles(f)}
                onTemplates={() => setDialog('templates')}
                onHelp={() => setDialog('shortcuts')}
                onLibraries={() => setDialog('libraries')}
              />
            </Suspense>
          ) : (
            <div className="canvas empty">
              This workspace has no pages. Use “Add page” in the sidebar to
              start.
            </div>
          )}
          {page && redacting && (
            <RedactOverlay
              pageId={page.id}
              onDone={() => setRedacting(false)}
              onError={(msg) => notify(msg, 'error')}
            />
          )}
          {page && notesOpen && (
            <NotesPanel
              key={`${page.id}:${epoch}:${reloadToken}`}
              pageId={page.id}
              readOnly={readOnly}
            />
          )}
        </div>
      </main>
      <OcrStatus />
      <Notice />
      {dialog === 'shortcuts' && <Shortcuts onClose={() => setDialog(null)} />}
      {dialog === 'privacy' && <Privacy onClose={() => setDialog(null)} />}
      {dialog === 'libraries' && (
        <CommunityLibraries onClose={() => setDialog(null)} />
      )}
      {dialog === 'mermaid-guide' && (
        <MermaidGuide
          onClose={() => setDialog(null)}
          onTry={(code) => {
            setDialog(null)
            const api = getCanvasApi()
            if (api) openMermaidWith(api, code)
          }}
        />
      )}
      {dialog === 'palette' && (
        <CommandPalette commands={commands} onClose={() => setDialog(null)} />
      )}
      {dialog === 'search' && workspaceId && (
        <SearchDialog
          workspaceId={workspaceId}
          onOpen={openResult}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'link' && (
        <PagePicker
          title="Link selection to a page"
          pages={pages.filter((p) => p.id !== pageId)}
          onClose={() => setDialog(null)}
          onPick={(target) => {
            const api = getCanvasApi()
            if (!api || !linkSelectionTo(api, pageLink(target.id)))
              notify('Select a shape or text first.', 'error')
          }}
        />
      )}
      {presenting && (
        <Presentation
          onExit={() => setPresenting(false)}
          onEmpty={() => {
            setPresenting(false)
            notify(
              'Add frames (press F) to make slides, then present.',
              'error',
            )
          }}
        />
      )}
      {dialog === 'templates' && (
        <TemplatePicker
          onPick={(id, name) => void newPageFromTemplate(id, name)}
          onClose={() => setDialog(null)}
        />
      )}
      <Suspense fallback={null}>
        {dialog === 'github' && <SyncDialog onClose={() => setDialog(null)} />}
        {dialog === 'disconnect' && (
          <DisconnectDialog onClose={() => setDialog(null)} />
        )}
        {dialog === 'history' && (
          <HistoryDialog onClose={() => setDialog(null)} />
        )}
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

/** EC-08: OCR runs in a worker; show progress and let the user stop it. */
function OcrStatus() {
  const progress = useApp((s) => s.ocrProgress)
  if (!progress) return null
  return (
    <div className="ocr-status" role="status" aria-live="polite">
      Reading text in images… {progress.done}/{progress.total}
      <progress
        max={progress.total}
        value={progress.done}
        aria-label="Text recognition progress"
      />
      <button onClick={() => void cancelOcr()}>Cancel</button>
    </div>
  )
}
