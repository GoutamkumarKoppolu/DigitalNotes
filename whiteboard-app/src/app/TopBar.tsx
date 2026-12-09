import { useId, useRef, type ReactNode } from 'react'
import {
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
import * as I from './ui/icons'
import { Tip } from './ui/Tip'

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

interface Props {
  readOnly: boolean
  onFiles: (files: File[]) => void
  onSaveToGitHub: () => void
  onConnectGitHub: () => void
  onDisconnectGitHub: () => void
  onShortcuts: () => void
  onPrivacy: () => void
  onSearch: () => void
  onCommands: () => void
  onRedact: () => void
  onHistory: () => void
  onPresent: () => void
  onMermaidGuide: () => void
  onLibraries: () => void
}

/** A menu entry that says what it produces, so nobody has to guess. */
function MenuItem({
  icon,
  label,
  desc,
  onClick,
  disabled,
}: {
  icon?: ReactNode
  label: string
  desc: string
  onClick: () => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <button
      className="menu-item"
      aria-label={label}
      aria-describedby={id}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span className="menu-text">
        <span className="menu-label">{label}</span>
        <span className="menu-desc" id={id}>
          {desc}
        </span>
      </span>
    </button>
  )
}

export function TopBar({
  readOnly,
  onFiles,
  onSaveToGitHub,
  onConnectGitHub,
  onDisconnectGitHub,
  onShortcuts,
  onPrivacy,
  onSearch,
  onCommands,
  onRedact,
  onHistory,
  onPresent,
  onMermaidGuide,
  onLibraries,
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
    sidebarOpen,
    setSidebarOpen,
    githubConnected,
  } = useApp()
  const imageInput = useRef<HTMLInputElement>(null)
  const importInput = useRef<HTMLInputElement>(null)
  const page = pages.find((p) => p.id === pageId)
  const name = page?.slug ?? 'page'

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
      <Tip
        title="Workspaces and pages"
        text="Show or hide the list of your workspaces and pages."
        align="start"
      >
        <button
          className="icon-btn"
          aria-label="Toggle sidebar"
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen(!sidebarOpen)}
        >
          <I.PanelLeft />
        </button>
      </Tip>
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
        <span
          className={`save-state ${saveState}`}
          role="status"
          aria-live="polite"
        >
          {saveState === 'saving'
            ? 'Saving…'
            : saveState === 'saved'
              ? 'Saved locally'
              : saveState === 'failed'
                ? 'Not saved'
                : ''}
        </span>

        <div className="group" role="group" aria-label="Add to the board">
          <Tip
            title="Insert image"
            text="Pick images from your computer. You can also paste them or drag them onto the board."
            shortcut={`${mod}+V`}
          >
            <button
              aria-label="Insert image"
              disabled={readOnly}
              onClick={() => imageInput.current?.click()}
            >
              <I.ImageIcon />
              <span className="btn-label">Insert image</span>
            </button>
          </Tip>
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
        </div>

        <details className="menu">
          <summary aria-label="Export">
            <I.Download />
            <span className="btn-label">Export</span>
            <I.ChevronDown />
          </summary>
          <div className="menu-items">
            <p className="menu-heading">This page</p>
            <MenuItem
              label="Page as PNG"
              desc="A picture of this page, for slides or chat."
              onClick={withApi((api) => exportPng(api, name))}
            />
            <MenuItem
              label="Page as SVG"
              desc="A sharp picture that scales to any size."
              onClick={withApi((api) => exportSvg(api, name))}
            />
            <MenuItem
              label="Page as PDF"
              desc="This page as a printable PDF."
              onClick={run(() =>
                workspaceId && pageId
                  ? exportPdf(workspaceId, pageId)
                  : undefined,
              )}
            />
            <MenuItem
              label="Page as .excalidraw"
              desc="Open this page in Excalidraw."
              onClick={withApi((api) => exportExcalidraw(api, name))}
            />
            <MenuItem
              label="Page as JSON"
              desc="This page's raw data, for developers."
              onClick={run(async () => {
                const fresh = pageId ? await db.pages.get(pageId) : undefined
                if (fresh) exportPageJson(fresh)
              })}
            />
            <p className="menu-heading">Whole workspace</p>
            <MenuItem
              label="All pages as PDF"
              desc="Every page in one PDF, in sidebar order."
              onClick={run(() =>
                workspaceId ? exportPdf(workspaceId) : undefined,
              )}
            />
            <MenuItem
              label="Workspace as .zip"
              desc="A full backup: pages, notes and images. Import it any time."
              onClick={run(() =>
                workspaceId ? exportWorkspaceZip(workspaceId) : undefined,
              )}
            />
          </div>
        </details>

        <details className="menu">
          <summary aria-label="More">
            <I.More />
            <span className="btn-label">More</span>
            <I.ChevronDown />
          </summary>
          <div className="menu-items">
            <p className="menu-heading">Diagrams</p>
            <MenuItem
              icon={<I.Diagram />}
              label="Insert Mermaid diagram"
              desc="Paste Mermaid text and get a diagram you can edit."
              disabled={readOnly}
              onClick={withApi(openMermaid)}
            />
            <MenuItem
              icon={<I.Help />}
              label="Mermaid cheat sheet"
              desc="Examples for every diagram type, and the syntax for each shape and arrow."
              onClick={onMermaidGuide}
            />
            <MenuItem
              icon={<I.Library />}
              label="Community libraries…"
              desc="Add free system-design and flowchart shape sets: C4, UML, BPMN, cloud patterns, networks."
              disabled={readOnly}
              onClick={onLibraries}
            />
            <MenuItem
              icon={<I.Tidy />}
              label="Auto-layout: top-down"
              desc="Neatly arrange connected shapes from top to bottom."
              disabled={readOnly}
              onClick={withApi((api) => applyAutoLayout(api, 'TB'))}
            />
            <MenuItem
              icon={<I.Tidy />}
              label="Auto-layout: left-right"
              desc="Neatly arrange connected shapes from left to right."
              disabled={readOnly}
              onClick={withApi((api) => applyAutoLayout(api, 'LR'))}
            />
            <MenuItem
              icon={<I.EyeOff />}
              label="Redact selected image"
              desc="Black out parts of an image before you share it. Select the image first."
              disabled={readOnly}
              onClick={onRedact}
            />
            <p className="menu-heading">Page</p>
            <MenuItem
              icon={<I.Present />}
              label="Present"
              desc="Show your frames as full-screen slides. Esc to stop."
              onClick={onPresent}
            />
            <MenuItem
              icon={<I.History />}
              label="Page history…"
              desc="See and restore earlier versions saved to GitHub."
              onClick={onHistory}
            />
            <MenuItem
              icon={<I.CommandIcon />}
              label="All commands…"
              desc={`Every action and shape by name (${mod}+K).`}
              onClick={onCommands}
            />
            <MenuItem
              icon={<I.Shield />}
              label="Privacy"
              desc="What InkVault keeps, and what it never collects."
              onClick={onPrivacy}
            />
          </div>
        </details>

        <div className="group" role="group" aria-label="Find and view">
          <Tip
            title="Search all pages"
            text="Find text on every page: notes, shapes and words inside images."
            shortcut={`${mod}+Shift+F`}
          >
            <button
              className="icon-btn"
              onClick={onSearch}
              aria-label="Search all pages"
            >
              <I.SearchIcon />
            </button>
          </Tip>
          <Tip
            title="Import"
            text="Open a workspace .zip, an .excalidraw or JSON page, or images."
          >
            <button
              className="icon-btn"
              aria-label="Import"
              disabled={readOnly}
              onClick={() => importInput.current?.click()}
            >
              <I.Upload />
            </button>
          </Tip>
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
          <Tip
            title="Notes"
            text="Write notes for this page in Markdown. They are saved with the page."
            shortcut={`${mod}+\\`}
          >
            <button
              className="icon-btn"
              aria-pressed={notesOpen}
              onClick={toggleNotes}
              aria-label="Toggle notes panel"
            >
              <I.NotesIcon />
            </button>
          </Tip>
          <Tip
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            text="Changes the colours of the app and the board."
          >
            <button
              className="icon-btn"
              aria-label={
                theme === 'dark'
                  ? 'Switch to light theme'
                  : 'Switch to dark theme'
              }
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <I.Sun /> : <I.Moon />}
            </button>
          </Tip>
          <Tip
            title="Help"
            text="How to use every feature, and all keyboard shortcuts."
            shortcut="?"
            align="end"
          >
            <button
              className="icon-btn"
              aria-label="Help and keyboard shortcuts"
              onClick={onShortcuts}
            >
              <I.Help />
            </button>
          </Tip>
        </div>

        {githubConnected ? (
          <>
            <Tip
              title="Disconnect GitHub"
              text="Sign this browser out of GitHub. Your boards stay here and in your repos."
              align="end"
            >
              <button
                className="github"
                aria-label="Disconnect GitHub"
                onClick={onDisconnectGitHub}
              >
                <I.LogOut />
                <span className="btn-label">Disconnect GitHub</span>
              </button>
            </Tip>
            <Tip
              title="Save to GitHub"
              text="Keeps a copy of this workspace in a GitHub repo you choose: a backup with history, on any device."
              shortcut={`${mod}+Shift+S`}
              align="end"
            >
              <button
                className="primary github"
                aria-label="Save to GitHub"
                onClick={onSaveToGitHub}
              >
                <I.GitHubIcon />
                <span className="btn-label">Save to GitHub</span>
              </button>
            </Tip>
          </>
        ) : (
          <Tip
            title="Connect GitHub"
            text="Optional. Sign in to GitHub to keep your workspaces in a repo you choose: a backup with history, on any device. The app sees only the repos you pick."
            align="end"
          >
            <button
              className="primary github"
              aria-label="Connect GitHub"
              onClick={onConnectGitHub}
            >
              <I.GitHubIcon />
              <span className="btn-label">Connect GitHub</span>
            </button>
          </Tip>
        )}
      </div>
    </header>
  )
}
