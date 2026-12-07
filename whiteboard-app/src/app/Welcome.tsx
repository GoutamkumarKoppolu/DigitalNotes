import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { APP_NAME } from '../config'
import { useApp } from './store'
import { Privacy } from './Privacy'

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
      <h1>{APP_NAME}</h1>
      <p className="lead">
        A free, private whiteboard. No account needed: your work stays in this
        browser unless you choose to save it.
      </p>
      <form
        className="welcome-create"
        onSubmit={(e) => {
          e.preventDefault()
          void createWorkspace(name)
        }}
      >
        <label htmlFor="workspace-name">Name your workspace</label>
        <div className="row">
          <input
            id="workspace-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Placement Prep"
            maxLength={200}
            required
            autoFocus
          />
          <button type="submit" className="primary">
            Create
          </button>
        </div>
      </form>
      <div className="welcome-secondary row">
        <button onClick={() => fileInput.current?.click()}>Import file</button>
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
        <button onClick={() => setOpening(true)}>Open from GitHub</button>
      </div>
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
