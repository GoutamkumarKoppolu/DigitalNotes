import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { APP_NAME } from '../config'
import { useApp } from './store'
import { Privacy } from './Privacy'
import * as I from './ui/icons'

const OpenDialog = lazy(() => import('../features/github/OpenDialog'))

export function Welcome() {
  const {
    createWorkspace,
    refresh,
    openWorkspace,
    notify,
    pendingGitHub,
    clearPendingGitHub,
  } = useApp()
  const [name, setName] = useState('')
  const [opening, setOpening] = useState(() => !!pendingGitHub) // back from GitHub's login page
  const [privacy, setPrivacy] = useState(false)
  useEffect(() => {
    if (pendingGitHub) clearPendingGitHub()
  }, [pendingGitHub, clearPendingGitHub])
  const fileInput = useRef<HTMLInputElement>(null)

  return (
    <main className="welcome">
      <div className="welcome-brand">
        <span className="brand-mark" aria-hidden="true">
          IV
        </span>
        <h1>{APP_NAME}</h1>
      </div>
      <p className="lead">
        A free, private whiteboard for notes, diagrams and system designs. No
        account needed: your work stays in this browser unless you choose to
        save it.
      </p>
      <form
        className="welcome-create"
        onSubmit={(e) => {
          e.preventDefault()
          void createWorkspace(name)
        }}
      >
        <label htmlFor="workspace-name">
          Name your workspace <span className="optional">(optional)</span>
        </label>
        <div className="row">
          <input
            id="workspace-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Untitled workspace"
            maxLength={200}
            autoFocus
          />
          <button type="submit" className="primary">
            Create
          </button>
        </div>
      </form>
      <div className="welcome-secondary row">
        <button onClick={() => fileInput.current?.click()}>
          <I.Upload /> Import file
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".zip"
          hidden
          aria-label="Choose a workspace zip"
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            try {
              const { importFiles } = await import('../features/io/importers')
              const [result] = await importFiles(files, undefined)
              await refresh()
              if (result?.workspaceId) await openWorkspace(result.workspaceId)
            } catch (err) {
              notify(
                err instanceof Error ? err.message : 'Import failed.',
                'error',
              )
            }
          }}
        />
        <button onClick={() => setOpening(true)}>
          <I.GitHubIcon /> Open from GitHub
        </button>
      </div>
      <ul className="features" aria-label="What you can do">
        <li>
          <I.Diagram />
          <span>
            <strong>Draw and diagram</strong>
            Shapes, arrows and 100+ flowchart and system-design parts, plus
            ready-made templates.
          </span>
        </li>
        <li>
          <I.NotesIcon />
          <span>
            <strong>Notes, images, search</strong>
            Notes for every page, pasted screenshots, and search across
            everything, even text in images.
          </span>
        </li>
        <li>
          <I.Shield />
          <span>
            <strong>Private by default</strong>
            Saved in this browser. Back up to your own GitHub repo only if you
            want to.
          </span>
        </li>
      </ul>
      <p className="privacy">
        No analytics, no tracking, no account. The app talks only to its own
        site and, if you connect it, to GitHub.{' '}
        <button className="link" onClick={() => setPrivacy(true)}>
          Privacy
        </button>
      </p>
      {privacy && <Privacy onClose={() => setPrivacy(false)} />}
      {opening && (
        <Suspense fallback={null}>
          <OpenDialog
            onClose={() => setOpening(false)}
            onOpened={async (id) => {
              setOpening(false)
              await refresh()
              await openWorkspace(id)
            }}
          />
        </Suspense>
      )}
    </main>
  )
}
