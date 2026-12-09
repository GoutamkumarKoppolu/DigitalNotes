import { useCallback, useEffect, useState } from 'react'
import { useApp } from '../../app/store'
import { Modal } from '../../app/ui/Modal'
import { APP_NAME } from '../../config'
import {
  filesToWorkspace,
  type ImportedWorkspace,
} from '../../format/serialize'
import { db, type Link } from '../../storage/db'
import { storeImportedWorkspace } from '../../storage/repo'
import { connect, isConnected, manageRepoAccess } from './auth'
import { GitHubError } from './client'
import { gh } from './local'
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
      note?: string
    }
  | { name: 'noAccess'; full: string }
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

  const target = useApp((s) => s.openTarget)
  const clearOpenTarget = useApp((s) => s.clearOpenTarget)

  const listRepo = (repo: RepoInfo) =>
    listRemoteWorkspaces(gh, {
      repoOwner: repo.owner,
      repoName: repo.name,
      branch: repo.defaultBranch,
    })

  const start = useCallback(async () => {
    // Read, not subscribed: clearing the target below must not restart the dialog without it.
    const target = useApp.getState().openTarget
    if (!(await isConnected())) return setStep({ name: 'connect' })
    try {
      setStep({ name: 'loading', text: 'Loading your repos…' })
      const repos = await listGrantedRepos(gh)
      if (target) {
        // From an "Open in InkVault" link: go straight to that repo and workspace.
        const full = `${target.owner}/${target.name}`
        const repo = repos.find(
          (r) => `${r.owner}/${r.name}`.toLowerCase() === full.toLowerCase(),
        )
        if (!repo) return setStep({ name: 'noAccess', full }) // keep the target for "Try again"
        clearOpenTarget()
        if ((await checkRepo(gh, repo.owner, repo.name)).status !== 'marker')
          return fail(new Error(`${full} has no boards saved with this app.`))
        setStep({ name: 'loading', text: 'Looking for workspaces…' })
        const { headSha, tree, workspaces } = await listRepo(repo)
        const ws = workspaces.find((w) => w.slug === target.workspace)
        if (ws) return await openWorkspace(repo, headSha, tree, ws)
        return setStep({
          name: 'workspaces',
          repo,
          headSha,
          tree,
          list: workspaces,
          note: target.workspace
            ? 'That workspace is no longer in this repo (it may have been renamed). These are:'
            : undefined,
        })
      }
      const usable: RepoInfo[] = []
      for (const r of repos)
        if ((await checkRepo(gh, r.owner, r.name)).status === 'marker')
          usable.push(r)
      // Usually there is one boards repo: skip the list and show its workspaces.
      if (usable.length === 1) return await openRepo(usable[0])
      setStep({ name: 'repos', repos: usable })
    } catch (e) {
      fail(e)
    }
    // openWorkspace is a plain function declared below; it reads no changing state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearOpenTarget])

  useEffect(() => {
    void Promise.resolve().then(start) // state is set once the checks finish, not during the effect
  }, [start])

  async function openRepo(repo: RepoInfo) {
    try {
      setStep({ name: 'loading', text: 'Looking for workspaces…' })
      const { headSha, tree, workspaces } = await listRepo(repo)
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

  // Back from another tab (e.g. GitHub, where access was given): look again.
  const waiting = step.name === 'repos' || step.name === 'noAccess'
  useEffect(() => {
    if (!waiting) return
    const onFocus = () => void start()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [waiting, start])

  return (
    <Modal title="Open from GitHub" onClose={onClose}>
      {step.name === 'loading' && <p role="status">{step.text}</p>}
      {step.name === 'connect' && (
        <>
          <p>
            {target
              ? `Connect GitHub to open the boards in ${target.owner}/${target.name}.`
              : 'Connect GitHub to open workspaces you saved there before.'}
          </p>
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
            <p>
              No repos with saved workspaces are shared with the app. To start
              one, close this and click Save to GitHub.
            </p>
          )}
          <div className="modal-actions">
            <button onClick={() => void manageRepoAccess('open')}>
              Give {APP_NAME} access
            </button>
          </div>
        </>
      )}
      {step.name === 'noAccess' && (
        <>
          <p role="alert">
            This app can't see <strong>{step.full}</strong> yet. Give it access
            to that repo on GitHub, then try again.
          </p>
          <div className="modal-actions">
            <button onClick={() => void manageRepoAccess('open')}>
              Give {APP_NAME} access
            </button>
            <button className="primary" onClick={() => void start()}>
              Try again
            </button>
          </div>
        </>
      )}
      {step.name === 'workspaces' && (
        <>
          <p>
            {step.note ?? (
              <>
                Workspaces in{' '}
                <strong>
                  {step.repo.owner}/{step.repo.name}
                </strong>
                :
              </>
            )}
          </p>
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
            {/* The repo list may have been skipped: this is how to reach another repo. */}
            <button onClick={() => void manageRepoAccess('open')}>
              Give {APP_NAME} access
            </button>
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
        </>
      )}
    </Modal>
  )
}
