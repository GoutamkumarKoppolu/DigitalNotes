import { useEffect, useState } from 'react'
import { Modal } from '../../app/ui/Modal'
import {
  filesToWorkspace,
  type ImportedWorkspace,
} from '../../format/serialize'
import { db, type Link } from '../../storage/db'
import { storeImportedWorkspace } from '../../storage/repo'
import { connect, isConnected } from './auth'
import { GitHubError } from './client'
import { gh } from './local'
import { INSTALL_URL } from './SyncDialog'
import {
  checkRepo,
  downloadWorkspace,
  listGrantedRepos,
  listRemoteWorkspaces,
  type RepoInfo,
} from './sync'

// F-GH-06 / spec §10.8: load workspaces from a linked repo (e.g. on a second device).

type Remote = { slug: string; name: string; id: string }
type Step =
  | { name: 'loading'; text: string }
  | { name: 'connect' }
  | { name: 'repos'; repos: RepoInfo[] }
  | {
      name: 'workspaces'
      repo: RepoInfo
      headSha: string
      tree: Record<string, string>
      list: Remote[]
    }
  | {
      name: 'exists'
      repo: RepoInfo
      headSha: string
      imported: ImportedWorkspace
      shas: Record<string, string>
    }
  | { name: 'error'; message: string }

export default function OpenDialog({
  onClose,
  onOpened,
}: {
  onClose: () => void
  onOpened: (workspaceId: string) => void
}) {
  const [step, setStep] = useState<Step>({ name: 'loading', text: 'Checking…' })
  const fail = (e: unknown) =>
    setStep({
      name: 'error',
      message: e instanceof Error ? e.message : 'Something went wrong.',
    })

  useEffect(() => {
    void (async () => {
      if (!(await isConnected())) return setStep({ name: 'connect' })
      try {
        setStep({ name: 'loading', text: 'Loading your repos…' })
        const repos = await listGrantedRepos(gh)
        const usable: RepoInfo[] = []
        for (const r of repos)
          if ((await checkRepo(gh, r.owner, r.name)).status === 'marker')
            usable.push(r)
        setStep({ name: 'repos', repos: usable })
      } catch (e) {
        fail(e)
      }
    })()
  }, [])

  async function openRepo(repo: RepoInfo) {
    try {
      setStep({ name: 'loading', text: 'Looking for workspaces…' })
      const link = {
        repoOwner: repo.owner,
        repoName: repo.name,
        branch: repo.defaultBranch,
      }
      const { headSha, tree, workspaces } = await listRemoteWorkspaces(gh, link)
      setStep({ name: 'workspaces', repo, headSha, tree, list: workspaces })
    } catch (e) {
      fail(e)
    }
  }

  async function finish(
    repo: RepoInfo,
    headSha: string,
    imported: ImportedWorkspace,
    shas: Record<string, string>,
    mode: 'auto' | 'replace' | 'copy',
  ) {
    const id = await storeImportedWorkspace(imported, mode, mode !== 'copy')
    if (mode !== 'copy') {
      const link: Link = {
        workspaceId: id,
        repoOwner: repo.owner,
        repoName: repo.name,
        branch: repo.defaultBranch,
        installationId: repo.installationId,
        lastSyncedCommitSha: headSha,
        lastSyncedBlobShas: shas,
      }
      await db.links.put(link) // so this device can sync back
    }
    onOpened(id)
  }

  async function openWorkspace(
    repo: RepoInfo,
    headSha: string,
    tree: Record<string, string>,
    ws: Remote,
  ) {
    try {
      setStep({ name: 'loading', text: `Downloading ${ws.name}…` })
      const { files, shas } = await downloadWorkspace(
        gh,
        { repoOwner: repo.owner, repoName: repo.name },
        tree,
        ws.slug,
      )
      const imported = await filesToWorkspace(files) // validates everything (SEC-08)
      if (await db.workspaces.get(imported.workspace.id))
        return setStep({ name: 'exists', repo, headSha, imported, shas })
      await finish(repo, headSha, imported, shas, 'auto')
    } catch (e) {
      fail(
        e instanceof GitHubError
          ? e
          : e instanceof Error
            ? new Error(`Couldn't open this workspace: ${e.message}`)
            : e,
      )
    }
  }

  return (
    <Modal title="Open from GitHub" onClose={onClose}>
      {step.name === 'loading' && <p role="status">{step.text}</p>}
      {step.name === 'connect' && (
        <>
          <p>Connect GitHub to open workspaces you saved there before.</p>
          <div className="modal-actions">
            <button onClick={onClose}>Cancel</button>
            <button
              className="primary"
              onClick={async () => {
                await db.settings.put({ key: 'githubPending', value: 'open' })
                connect()
              }}
            >
              Connect GitHub
            </button>
          </div>
        </>
      )}
      {step.name === 'repos' && (
        <>
          {step.repos.length ? (
            <ul className="repo-list" aria-label="Repos with saved workspaces">
              {step.repos.map((r) => (
                <li key={`${r.owner}/${r.name}`}>
                  <span className="repo-name">
                    {r.owner}/{r.name}
                  </span>
                  <button
                    onClick={() => void openRepo(r)}
                    aria-label={`Open ${r.owner}/${r.name}`}
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>No repos with saved workspaces are shared with the app.</p>
          )}
          <div className="modal-actions">
            <a
              className="button"
              href={INSTALL_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Manage repo access
            </a>
            <button onClick={onClose}>Close</button>
          </div>
        </>
      )}
      {step.name === 'workspaces' && (
        <>
          <ul className="repo-list" aria-label="Workspaces in this repo">
            {step.list.map((ws) => (
              <li key={ws.slug}>
                <span className="repo-name">{ws.name}</span>
                <button
                  onClick={() =>
                    void openWorkspace(step.repo, step.headSha, step.tree, ws)
                  }
                  aria-label={`Open workspace ${ws.name}`}
                >
                  Open
                </button>
              </li>
            ))}
          </ul>
          {!step.list.length && <p>This repo has no workspaces yet.</p>}
          <div className="modal-actions">
            <button onClick={onClose}>Close</button>
          </div>
        </>
      )}
      {step.name === 'exists' && (
        <>
          <p>
            “{step.imported.workspace.name}” is already in this browser. Which
            copy do you want?
          </p>
          <div className="modal-actions">
            <button
              onClick={() =>
                void finish(
                  step.repo,
                  step.headSha,
                  step.imported,
                  step.shas,
                  'replace',
                )
              }
            >
              Replace local
            </button>
            <button onClick={onClose}>Keep local</button>
            <button
              className="primary"
              onClick={() =>
                void finish(
                  step.repo,
                  step.headSha,
                  step.imported,
                  step.shas,
                  'copy',
                )
              }
            >
              Keep both
            </button>
          </div>
        </>
      )}
      {step.name === 'error' && (
        <>
          <p role="alert">{step.message}</p>
          <div className="modal-actions">
            <button onClick={onClose}>Close</button>
          </div>
        </>
      )}
    </Modal>
  )
}
