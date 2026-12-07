import { useRef } from 'react'
import {
  addStickyNote,
  applyAutoLayout,
  getCanvasApi,
  openMermaid,
} from '../features/canvas/api'
import {
  exportExcalidraw,
  exportPageJson,
  exportPdf,
  exportPng,
  exportSvg,
  exportWorkspaceZip,
} from '../features/io/exporters'
import { db } from '../storage/db'
import { useApp } from './store'

interface Props {
  readOnly: boolean
  onFiles: (files: File[]) => void
  onSaveToGitHub: () => void
  onShortcuts: () => void
  onPrivacy: () => void
  onSearch: () => void
  onCommands: () => void
  onRedact: () => void
  onHistory: () => void
  onPresent: () => void
}

export function TopBar({
  readOnly,
  onFiles,
  onSaveToGitHub,
  onShortcuts,
  onPrivacy,
  onSearch,
  onCommands,
  onRedact,
  onHistory,
  onPresent,
}: Props) {
  const {
    pages,
    pageId,
    workspaceId,
    openPage,
    theme,
    setTheme,
    notesOpen,
    toggleNotes,
    saveState,
    notify,
  } = useApp()
  const imageInput = useRef<HTMLInputElement>(null)
  const importInput = useRef<HTMLInputElement>(null)
  const page = pages.find((p) => p.id === pageId)

  const run = (fn: () => Promise<void> | void) => async () => {
    try {
      await fn()
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Something went wrong.',
        'error',
      )
    }
  }
  const withApi = (
    fn: (
      api: NonNullable<ReturnType<typeof getCanvasApi>>,
    ) => Promise<void> | void,
  ) =>
    run(() => {
      const api = getCanvasApi()
      if (api) return fn(api)
    })

  return (
    <header className="topbar">
      <div className="tabs" role="tablist" aria-label="Open pages">
        {pages.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={p.id === pageId}
            onClick={() => openPage(p.id)}
            title={p.title}
          >
            {p.title}
          </button>
        ))}
      </div>
      <div className="actions">
        <span className="save-state" role="status" aria-live="polite">
          {saveState === 'saving'
            ? 'Saving…'
            : saveState === 'saved'
              ? 'Saved locally'
              : saveState === 'failed'
                ? 'Not saved'
                : ''}
        </span>
        <button
          disabled={readOnly}
          onClick={withApi((api) => void addStickyNote(api))}
        >
          Sticky note
        </button>
        <button disabled={readOnly} onClick={() => imageInput.current?.click()}>
          Insert image
        </button>
        <input
          ref={imageInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Choose images"
          onChange={(e) => {
            onFiles([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        <details className="menu">
          <summary>Export</summary>
          <div className="menu-items">
            <button
              onClick={withApi((api) => exportPng(api, page?.slug ?? 'page'))}
            >
              Page as PNG
            </button>
            <button
              onClick={withApi((api) => exportSvg(api, page?.slug ?? 'page'))}
            >
              Page as SVG
            </button>
            <button
              onClick={run(async () => {
                const fresh = pageId ? await db.pages.get(pageId) : undefined
                if (fresh) exportPageJson(fresh)
              })}
            >
              Page as JSON
            </button>
            <button
              onClick={run(() =>
                workspaceId ? exportWorkspaceZip(workspaceId) : undefined,
              )}
            >
              Workspace as .zip
            </button>
            <button
              onClick={withApi((api) =>
                exportExcalidraw(api, page?.slug ?? 'page'),
              )}
            >
              Page as .excalidraw
            </button>
            <button
              onClick={run(() =>
                workspaceId && pageId
                  ? exportPdf(workspaceId, pageId)
                  : undefined,
              )}
            >
              Page as PDF
            </button>
            <button
              onClick={run(() =>
                workspaceId ? exportPdf(workspaceId) : undefined,
              )}
            >
              All pages as PDF
            </button>
          </div>
        </details>
        <details className="menu">
          <summary>More</summary>
          <div className="menu-items">
            <button disabled={readOnly} onClick={withApi(openMermaid)}>
              Insert Mermaid diagram
            </button>
            <button
              disabled={readOnly}
              onClick={withApi((api) => applyAutoLayout(api, 'TB'))}
            >
              Auto-layout: top-down
            </button>
            <button
              disabled={readOnly}
              onClick={withApi((api) => applyAutoLayout(api, 'LR'))}
            >
              Auto-layout: left-right
            </button>
            <button disabled={readOnly} onClick={onRedact}>
              Redact selected image
            </button>
            <button onClick={onHistory}>Page history…</button>
            <button onClick={onPresent}>Present</button>
            <button onClick={onCommands}>All commands…</button>
            <button onClick={onPrivacy}>Privacy</button>
          </div>
        </details>
        <button
          onClick={onSearch}
          aria-label="Search all pages"
          title="Search (Ctrl+Shift+F)"
        >
          Search
        </button>
        <button
          disabled={readOnly}
          onClick={() => importInput.current?.click()}
        >
          Import
        </button>
        <input
          ref={importInput}
          type="file"
          accept=".zip,.json,.excalidraw,.svg,image/*"
          multiple
          hidden
          aria-label="Choose files to import"
          onChange={(e) => {
            onFiles([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        <button className="github" onClick={onSaveToGitHub}>
          Save to GitHub
        </button>
        <button
          aria-pressed={notesOpen}
          onClick={toggleNotes}
          aria-label="Toggle notes panel"
          title="Notes (Ctrl+\)"
        >
          Notes
        </button>
        <button
          aria-label={
            theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
          }
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? '☀' : '☾'}
        </button>
        <button aria-label="Keyboard shortcuts" onClick={onShortcuts}>
          ?
        </button>
      </div>
    </header>
  )
}
