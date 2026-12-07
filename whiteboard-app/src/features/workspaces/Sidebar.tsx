import { useEffect, useState } from 'react'
import { useApp } from '../../app/store'
import * as I from '../../app/ui/icons'
import { Confirm, Modal } from '../../app/ui/Modal'
import { Tip } from '../../app/ui/Tip'
import { APP_NAME } from '../../config'
import { db } from '../../storage/db'
import * as repo from '../../storage/repo'
import { exportWorkspaceZip } from '../io/exporters'

type Pending =
  | { kind: 'deletePage'; id: string; title: string }
  | { kind: 'deleteWorkspace'; id: string; name: string }
  | { kind: 'newWorkspace' }
  | { kind: 'tags'; id: string; title: string; tags: string[] }
  | null

export function Sidebar({
  readOnly,
  onSaveToGitHub,
  onOpenFromGitHub,
  onNewFromTemplate,
}: {
  readOnly: boolean
  onSaveToGitHub: () => void
  onOpenFromGitHub: () => void
  onNewFromTemplate: () => void
}) {
  const {
    workspaces,
    pages,
    workspaceId,
    pageId,
    openWorkspace,
    openPage,
    refresh,
    createWorkspace,
    notify,
    tagFilter,
    setTagFilter,
    setSidebarOpen,
  } = useApp()
  // On narrow screens the sidebar is a drawer: close it once a page is chosen.
  const closeIfDrawer = () => {
    if (!window.matchMedia?.('(min-width: 901px)').matches)
      setSidebarOpen(false)
  }
  const allTags = [...new Set(pages.flatMap((p) => p.tags))].sort()
  const [renaming, setRenaming] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const workspace = workspaces.find((w) => w.id === workspaceId)

  const move = async (id: string, to: number) => {
    if (!workspaceId) return
    const order = pages.map((p) => p.id).filter((p) => p !== id)
    order.splice(Math.max(0, Math.min(order.length, to)), 0, id)
    await repo.reorderPages(workspaceId, order)
    await refresh()
  }

  return (
    <nav className="sidebar" aria-label="Workspaces and pages">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          IV
        </span>
        <span className="brand-name">{APP_NAME}</span>
        <button
          className="icon-btn drawer-close"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        >
          <I.Close />
        </button>
      </div>
      <div className="ws-switcher">
        <label htmlFor="ws-select">Workspace</label>
        <div className="ws-row">
          <select
            id="ws-select"
            value={workspaceId}
            onChange={(e) => void openWorkspace(e.target.value)}
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          {workspace && (
            <>
              <Tip
                title="Rename workspace"
                text="Give this workspace a new name."
              >
                <button
                  className="icon-btn"
                  onClick={() => setRenaming(`ws:${workspace.id}`)}
                  disabled={readOnly}
                  aria-label={`Rename workspace ${workspace.name}`}
                >
                  <I.Pencil />
                </button>
              </Tip>
              <Tip
                title="Delete workspace"
                text="Deletes it and all its pages from this browser. You'll be asked first."
                align="end"
              >
                <button
                  className="icon-btn danger"
                  onClick={() =>
                    setPending({
                      kind: 'deleteWorkspace',
                      id: workspace.id,
                      name: workspace.name,
                    })
                  }
                  disabled={readOnly}
                  aria-label={`Delete workspace ${workspace.name}`}
                >
                  <I.Trash />
                </button>
              </Tip>
            </>
          )}
        </div>
        <div className="row">
          <Tip
            title="New workspace"
            text="A separate space for a subject or project, with its own pages."
            align="start"
          >
            <button
              aria-label="New workspace"
              onClick={() => setPending({ kind: 'newWorkspace' })}
            >
              <I.Plus /> New
            </button>
          </Tip>
          <Tip
            title="Open from GitHub"
            text="Bring in a workspace you saved to GitHub, e.g. from another device."
          >
            <button aria-label="Open from GitHub" onClick={onOpenFromGitHub}>
              <I.GitHubIcon /> Open
            </button>
          </Tip>
        </div>
        {workspace && renaming === `ws:${workspace.id}` && (
          <RenameInput
            label="Workspace name"
            initial={workspace.name}
            onDone={async (name) => {
              setRenaming(null)
              if (name !== null) await repo.renameWorkspace(workspace.id, name)
              await refresh()
            }}
          />
        )}
      </div>

      <h2 className="sidebar-heading">Pages</h2>
      {allTags.length > 0 && (
        <div
          className="tag-filter row"
          role="group"
          aria-label="Filter pages by tag"
        >
          <button
            aria-pressed={!tagFilter}
            onClick={() => setTagFilter(undefined)}
          >
            All
          </button>
          {allTags.map((t) => (
            <button
              key={t}
              aria-pressed={tagFilter === t}
              onClick={() => setTagFilter(tagFilter === t ? undefined : t)}
            >
              #{t}
            </button>
          ))}
        </div>
      )}
      <ol className="page-list" aria-label="Pages">
        {pages.map((p, i) => (
          <li
            key={p.id}
            className={p.id === pageId ? 'active' : undefined}
            hidden={!!tagFilter && !p.tags.includes(tagFilter)}
            draggable={!readOnly && !tagFilter && renaming !== p.id}
            onDragStart={(e) => {
              setDragId(p.id)
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', p.id)
            }}
            onDragOver={(e) => dragId && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (dragId && dragId !== p.id) void move(dragId, i)
              setDragId(null)
            }}
            data-testid={`page-item-${p.title}`}
          >
            {renaming === p.id ? (
              <RenameInput
                label="Page name"
                initial={p.title}
                onDone={async (title) => {
                  setRenaming(null)
                  if (title !== null) await repo.renamePage(p.id, title)
                  await refresh()
                }}
              />
            ) : (
              <button
                className="page-open"
                aria-current={p.id === pageId ? 'page' : undefined}
                onClick={() => {
                  openPage(p.id)
                  closeIfDrawer()
                }}
              >
                {p.title}
              </button>
            )}
            <details className="menu page-menu">
              <summary aria-label={`Actions for ${p.title}`}>⋯</summary>
              <div className="menu-items">
                <button disabled={readOnly} onClick={() => setRenaming(p.id)}>
                  Rename
                </button>
                <button
                  disabled={readOnly}
                  onClick={async () => {
                    const copy = await repo.duplicatePage(p.id)
                    await refresh()
                    if (copy) openPage(copy.id)
                  }}
                >
                  Duplicate
                </button>
                <button
                  disabled={readOnly}
                  onClick={() =>
                    setPending({
                      kind: 'tags',
                      id: p.id,
                      title: p.title,
                      tags: p.tags,
                    })
                  }
                >
                  Tags…
                </button>
                <button
                  disabled={readOnly || i === 0}
                  onClick={() => void move(p.id, i - 1)}
                >
                  Move up
                </button>
                <button
                  disabled={readOnly || i === pages.length - 1}
                  onClick={() => void move(p.id, i + 1)}
                >
                  Move down
                </button>
                <button
                  className="danger"
                  disabled={readOnly}
                  onClick={() =>
                    setPending({ kind: 'deletePage', id: p.id, title: p.title })
                  }
                >
                  Delete
                </button>
              </div>
            </details>
          </li>
        ))}
      </ol>
      <div className="add-row">
        <Tip
          title="Add page"
          text="A new blank page in this workspace."
          align="start"
        >
          <button
            className="add-page"
            aria-label="Add page"
            disabled={readOnly || !workspaceId}
            onClick={async () => {
              if (!workspaceId) return
              const page = await repo.addPage(workspaceId)
              await refresh()
              openPage(page.id)
            }}
          >
            <I.Plus /> Add page
          </button>
        </Tip>
        <Tip
          title="New page from template"
          text="Start with a ready layout: flowchart, system design, mind map, kanban and more. You see a preview first."
          align="end"
        >
          <button
            className="add-page"
            aria-label="From template…"
            disabled={readOnly || !workspaceId}
            onClick={onNewFromTemplate}
          >
            <I.Template /> Template
          </button>
        </Tip>
      </div>

      <div className="sidebar-footer">
        {workspaceId && (
          <BrowserOnlyHint
            workspaceId={workspaceId}
            onSaveToGitHub={onSaveToGitHub}
          />
        )}
        <StorageUsage />
      </div>

      {pending?.kind === 'deletePage' && (
        <Confirm
          title="Delete page?"
          message={`"${pending.title}" will be deleted from this browser. If this workspace is saved to GitHub, the page is removed there on your next sync.`}
          confirmLabel="Delete page"
          onCancel={() => setPending(null)}
          onConfirm={async () => {
            setPending(null)
            await repo.deletePage(pending.id)
            await refresh()
          }}
        />
      )}
      {pending?.kind === 'deleteWorkspace' && (
        <Confirm
          title="Delete workspace?"
          message={`"${pending.name}" and all its pages will be deleted from this browser. Nothing is deleted on GitHub.`}
          confirmLabel="Delete workspace"
          onCancel={() => setPending(null)}
          onConfirm={async () => {
            setPending(null)
            await repo.deleteWorkspace(pending.id)
            await refresh()
            notify(`Deleted "${pending.name}".`)
          }}
        />
      )}
      {pending?.kind === 'tags' && (
        <Modal
          title={`Tags for “${pending.title}”`}
          onClose={() => setPending(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const raw = String(
                new FormData(e.currentTarget).get('tags') ?? '',
              )
              const tags = [
                ...new Set(
                  raw
                    .split(',')
                    .map((t) => t.trim().replace(/^#/, '').toLowerCase())
                    .filter(Boolean),
                ),
              ].slice(0, 20)
              setPending(null)
              await repo.savePage(pending.id, { tags })
              await refresh()
            }}
          >
            <label htmlFor="page-tags">Tags, separated by commas</label>
            <input
              id="page-tags"
              name="tags"
              defaultValue={pending.tags.join(', ')}
              placeholder="e.g. os, revision"
              autoFocus
              maxLength={400}
            />
            <div className="modal-actions">
              <button type="button" onClick={() => setPending(null)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                Save
              </button>
            </div>
          </form>
        </Modal>
      )}
      {pending?.kind === 'newWorkspace' && (
        <Modal title="New workspace" onClose={() => setPending(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const name = new FormData(e.currentTarget).get('name')
              setPending(null)
              await createWorkspace(String(name ?? ''))
            }}
          >
            <label htmlFor="new-ws-name">
              Name your workspace <span className="optional">(optional)</span>
            </label>
            <input
              id="new-ws-name"
              name="name"
              placeholder="Untitled workspace"
              maxLength={200}
              autoFocus
            />
            <div className="modal-actions">
              <button type="button" onClick={() => setPending(null)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                Create
              </button>
            </div>
          </form>
        </Modal>
      )}
    </nav>
  )
}

function RenameInput({
  label,
  initial,
  onDone,
}: {
  label: string
  initial: string
  onDone: (v: string | null) => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <input
      className="rename-input"
      aria-label={label}
      value={value}
      maxLength={200}
      autoFocus
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onDone(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone(value)
        if (e.key === 'Escape') onDone(null)
      }}
    />
  )
}

/** Spec §3 principle 8: one calm, dismissible hint per workspace; Export and GitHub offered equally. */
function BrowserOnlyHint({
  workspaceId,
  onSaveToGitHub,
}: {
  workspaceId: string
  onSaveToGitHub: () => void
}) {
  const key = `hintDismissed:${workspaceId}`
  const [show, setShow] = useState(false)
  useEffect(() => {
    void db.settings.get(key).then((s) => setShow(!s))
  }, [key])
  if (!show) return null
  const dismiss = () => {
    setShow(false)
    void db.settings.put({ key, value: true })
  }
  return (
    <aside className="hint" aria-label="About local storage">
      <div className="hint-head">
        <strong>Saved in this browser</strong>
        <button className="icon-btn" aria-label="Dismiss" onClick={dismiss}>
          <I.Close />
        </button>
      </div>
      <p>
        Clearing your browser's site data would remove it. Keep a copy
        elsewhere:
      </p>
      <div className="row">
        <button onClick={() => void exportWorkspaceZip(workspaceId)}>
          <I.Download /> Export
        </button>
        <button onClick={onSaveToGitHub}>
          <I.GitHubIcon /> Save to GitHub
        </button>
      </div>
    </aside>
  )
}

function StorageUsage() {
  const [text, setText] = useState('')
  useEffect(() => {
    void navigator.storage
      ?.estimate?.()
      .then(({ usage = 0, quota = 0 }) => {
        const size = (n: number) =>
          n >= 1024 ** 3
            ? `${(n / 1024 ** 3).toFixed(1)} GB`
            : `${(n / 1024 ** 2).toFixed(1)} MB`
        // The quota is the browser's whole allowance, so show it as room left, not a limit.
        setText(
          `${size(usage)} used in this browser${quota ? ` · ${size(quota - usage)} free` : ''}`,
        )
      })
      .catch(() => undefined) // unavailable or page closing: just show nothing
  }, [])
  return <p className="storage">{text}</p>
}
