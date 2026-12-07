import { useCallback, useEffect, useState } from 'react'
import { useApp } from '../../app/store'
import { APP_NAME } from '../../config'
import { Modal } from '../../app/ui/Modal'
import { EXT_BY_MIME } from '../../format/schema'
import {
  parseJsonFile,
  validatePage,
  workspaceDir,
} from '../../format/serialize'
import { sha256Hex } from '../../lib/hash'
import { pagesWithSecrets } from '../../security/secrets'
import { db, type Link } from '../../storage/db'
import * as repo from '../../storage/repo'
import { connect, disconnect, isConnected, manageRepoAccess } from './auth'
import { GitHubError } from './client'
import { gh, loadLocalWorkspace } from './local'
import {
  checkRepo,
  downloadPage,
  listGrantedRepos,
  planSync,
  pushSync,
  repoIsPrivate,
  type RepoInfo,
  type Safety,
  type SyncPlan,
} from './sync'

// Spec §13.1 item 3: connect → pick repo (with safety status) → preview → push → result.

// GitHub's own new-repo form, filled in; the app never creates repos itself (GH-04).
const NEW_REPO_URL = `https://github.com/new?${new URLSearchParams({
  name: 'inkvault-boards',
  visibility: 'private',
  owner: '@me',
})}`
const INSTALLATIONS_URL = 'https://github.com/settings/installations'

type Choice = 'mine' | 'github' | 'both'
type Step =
  | { name: 'loading'; text: string }
  | { name: 'naming' }
  | { name: 'connect' }
  | {
      name: 'pick'
      repos: (RepoInfo & { safety?: Safety })[]
      /** Repos that appeared since the list was last seen, e.g. just given access on GitHub. */
      added: string[]
    }
  | { name: 'public'; link: Link }
  | { name: 'conflicts'; link: Link; plan: SyncPlan; safety: Safety }
  | {
      name: 'preview'
      link: Link
      plan: SyncPlan
      safety: Safety
      secrets: string[]
    }
  | { name: 'done'; link: Link; commitSha: string | null }
  | { name: 'disconnected'; revoked: boolean }
  | { name: 'error'; message: string; kind?: string }

const fullName = (r: RepoInfo) => `${r.owner}/${r.name}`

const message = (e: unknown) =>
  e instanceof GitHubError || e instanceof Error
    ? e.message
    : 'Something went wrong. Try again.'

export default function SyncDialog({ onClose }: { onClose: () => void }) {
  const { workspaceId, workspaces, refresh } = useApp()
  const workspace = workspaces.find((w) => w.id === workspaceId)
  const [step, setStep] = useState<Step>({ name: 'loading', text: 'Checking…' })

  const fail = (e: unknown) =>
    setStep({
      name: 'error',
      message: message(e),
      kind: e instanceof GitHubError ? e.kind : undefined,
    })

  const plan = useCallback(
    async (link: Link) => {
      if (!workspaceId) return
      try {
        setStep({ name: 'loading', text: 'Comparing with GitHub…' })
        const safety = await checkRepo(gh, link.repoOwner, link.repoName)
        if (safety.status === 'refused')
          return setStep({
            name: 'error',
            message: safety.reason,
            kind: 'refused',
          })
        const full = `${link.repoOwner}/${link.repoName}`
        const acknowledged =
          (await db.settings.get(`publicAck:${full}`))?.value === true
        if (
          !acknowledged &&
          !(await repoIsPrivate(gh, link.repoOwner, link.repoName))
        )
          return setStep({ name: 'public', link })
        const local = await loadLocalWorkspace(workspaceId)
        const p = await planSync(gh, link, local, safety)
        if (p.conflicts.length)
          return setStep({ name: 'conflicts', link, plan: p, safety })
        if (!p.changes.length)
          return setStep({ name: 'done', link, commitSha: null })
        setStep({
          name: 'preview',
          link,
          plan: p,
          safety,
          secrets: pagesWithSecrets(local.pages),
        })
      } catch (e) {
        if (e instanceof GitHubError && e.kind === 'notFound')
          return setStep({
            name: 'error',
            kind: 'notFound',
            message: `This app no longer has access to ${link.repoOwner}/${link.repoName}. Your work here is safe.`,
          })
        fail(e)
      }
    },
    [workspaceId],
  )

  const choose = useCallback(
    async (r: RepoInfo) => {
      if (!workspaceId) return
      await plan({
        workspaceId,
        repoOwner: r.owner,
        repoName: r.name,
        branch: r.defaultBranch,
        installationId: r.installationId,
        lastSyncedCommitSha: null,
        lastSyncedBlobShas: {},
      })
    },
    [workspaceId, plan],
  )

  /**
   * List the repos the app can use. `known`: the repos listed before (when coming back to the
   * tab); otherwise those saved before leaving for GitHub's repo-access page, if any.
   */
  const pick = useCallback(
    async (known?: string[]) => {
      try {
        if (!known) setStep({ name: 'loading', text: 'Loading your repos…' })
        const repos = await listGrantedRepos(gh)
        const before =
          known ??
          ((await db.settings.get('reposBefore'))?.value as
            string[] | undefined)
        await db.settings.delete('reposBefore')
        const added = before
          ? repos.map(fullName).filter((n) => !before.includes(n))
          : []
        if (known && !added.length && repos.length === known.length) return // nothing changed
        const first = [
          ...repos.filter((r) => added.includes(fullName(r))),
          ...repos.filter((r) => !added.includes(fullName(r))),
        ]
        setStep({ name: 'pick', repos: first, added })
        const checked = await Promise.all(
          first.map(async (r) => ({
            ...r,
            safety: await checkRepo(gh, r.owner, r.name),
          })),
        )
        // Exactly one repo was just added and it can be used: go straight to the preview.
        const usable = checked.filter(
          (r) => added.includes(fullName(r)) && r.safety.status !== 'refused',
        )
        if (added.length === 1 && usable.length === 1)
          return await choose(usable[0])
        setStep((s) => (s.name === 'pick' ? { ...s, repos: checked } : s))
      } catch (e) {
        fail(e)
      }
    },
    [choose],
  )

  // Back from another tab (e.g. after creating a repo on GitHub): the list refreshes itself.
  const listed = step.name === 'pick' ? step.repos.map(fullName) : null
  const listedKey = listed?.join('\n') ?? null
  useEffect(() => {
    if (listedKey === null) return
    const onFocus = () => void pick(listedKey ? listedKey.split('\n') : [])
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [listedKey, pick])

  const begin = useCallback(
    async (askName: boolean) => {
      if (!workspaceId) return
      if (!navigator.onLine)
        return setStep({
          name: 'error',
          message:
            "You're offline. Your work is saved in this browser; sync when you're back online.",
        })
      const link = await db.links.get(workspaceId)
      // Naming is optional when creating; offer it once before the first save, since the
      // name becomes the folder name on GitHub.
      if (askName && !link) {
        const ws = await db.workspaces.get(workspaceId)
        const asked = await db.settings.get(`namePrompted:${workspaceId}`)
        if (ws?.name === repo.DEFAULT_WORKSPACE_NAME && !asked)
          return setStep({ name: 'naming' })
      }
      if (!(await isConnected())) return setStep({ name: 'connect' })
      if (link) await plan(link)
      else await pick()
    },
    [workspaceId, plan, pick],
  )

  useEffect(() => {
    void Promise.resolve().then(() => begin(true)) // state is set once the checks finish
  }, [begin])

  async function nameWorkspace(name: string | null) {
    if (!workspaceId) return
    await db.settings.put({ key: `namePrompted:${workspaceId}`, value: true })
    if (name?.trim()) {
      await repo.renameWorkspace(workspaceId, name)
      await refresh()
    }
    await begin(false)
  }

  async function push(link: Link, p: SyncPlan, safety: Safety) {
    if (!workspace) return
    try {
      setStep({ name: 'loading', text: 'Saving to GitHub…' })
      const result = await pushSync(gh, link, workspace, p, safety)
      await db.links.put(result.link) // relinking replaces the old link; nothing is deleted on GitHub
      setStep({ name: 'done', link: result.link, commitSha: result.commitSha })
    } catch (e) {
      fail(e)
    }
  }

  async function resolve(
    link: Link,
    p: SyncPlan,
    choices: Record<string, Choice>,
  ) {
    if (!workspace) return
    try {
      setStep({ name: 'loading', text: 'Applying your choices…' })
      const dir = workspaceDir(workspace)
      // The chosen pages now count as in sync with GitHub's current copy.
      const inConflict = (path: string) =>
        p.conflicts.some((c) => path.startsWith(`${dir}/pages/${c.slug}/`))
      const baseline: Record<string, string> = Object.fromEntries(
        Object.entries(link.lastSyncedBlobShas).filter(
          ([path]) => !inConflict(path),
        ),
      )
      for (const [path, sha] of Object.entries(p.remoteWorkspace))
        if (inConflict(path)) baseline[path] = sha
      for (const c of p.conflicts) {
        const pageDir = `${dir}/pages/${c.slug}`
        const choice = choices[c.slug] ?? 'both'
        if (choice === 'mine') continue
        const files = await downloadPage(gh, link, p.remoteWorkspace, pageDir)
        const local = (await repo.listPages(workspace.id)).find(
          (pg) => pg.slug === c.slug,
        )
        const json = files[`${pageDir}/page.json`]
        if (!json) {
          if (choice === 'github' && local) await repo.deletePage(local.id) // GitHub's copy deleted it
          continue
        }
        const remote = validatePage(parseJsonFile(json, 'page.json'))
        for (const [hash, ref] of Object.entries(remote.canvas.files)) {
          const bytes = files[`${pageDir}/${ref.asset}`]
          if (
            !bytes ||
            ref.asset !== `assets/${hash}.${EXT_BY_MIME[ref.mimeType]}` ||
            (await sha256Hex(bytes)) !== hash
          )
            throw new GitHubError(
              'other',
              `An image on "${remote.title}" on GitHub is missing or damaged.`,
            )
          await repo.putAsset({
            hash,
            mimeType: ref.mimeType,
            bytes,
            width: 0,
            height: 0,
            byteSize: bytes.length,
          })
        }
        const content = {
          canvas: remote.canvas,
          notesMarkdown: remote.notes.markdown,
          tags: remote.tags,
          ocr: remote.ocr,
        }
        if (choice === 'github' && local) {
          await repo.savePage(local.id, content)
          if (local.title !== remote.title)
            await repo.renamePage(local.id, remote.title)
        } else {
          const added = await repo.addPage(
            workspace.id,
            choice === 'both' ? `${remote.title} (from GitHub)` : remote.title,
            remote.canvas,
          )
          await repo.savePage(added.id, content)
        }
      }
      await refresh()
      await plan({
        ...link,
        lastSyncedCommitSha: p.headSha,
        lastSyncedBlobShas: baseline,
      })
    } catch (e) {
      fail(e)
    }
  }

  return (
    <Modal title="Save to GitHub" onClose={onClose}>
      <Body
        step={step}
        workspaceName={workspace?.name ?? ''}
        onName={(name) => void nameWorkspace(name)}
        onConnect={async () => {
          await db.settings.put({ key: 'githubPending', value: 'sync' })
          connect()
        }}
        onChoose={choose}
        onManageAccess={() =>
          void manageRepoAccess('sync', listed ?? undefined)
        }
        onAcknowledge={async (link) => {
          await db.settings.put({
            key: `publicAck:${link.repoOwner}/${link.repoName}`,
            value: true,
          })
          await plan(link)
        }}
        onCancelPublic={() => void pick()}
        onResolve={resolve}
        onPush={push}
        onChangeRepo={() => void pick()}
        onRetry={async () => {
          const link = workspaceId ? await db.links.get(workspaceId) : undefined
          if (link) await plan(link)
          else await pick()
        }}
        onDisconnect={async () => {
          setStep({ name: 'disconnected', revoked: await disconnect() })
        }}
        onClose={onClose}
      />
    </Modal>
  )
}

interface BodyProps {
  step: Step
  workspaceName: string
  onName: (name: string | null) => void
  onConnect: () => void
  onChoose: (r: RepoInfo) => void
  onManageAccess: () => void
  onAcknowledge: (link: Link) => void
  onCancelPublic: () => void
  onResolve: (
    link: Link,
    plan: SyncPlan,
    choices: Record<string, Choice>,
  ) => void
  onPush: (link: Link, plan: SyncPlan, s: Safety) => void
  onChangeRepo: () => void
  onRetry: () => void
  onDisconnect: () => void
  onClose: () => void
}

const SAFETY_LABEL: Record<Safety['status'], string> = {
  marker: 'InkVault repo ✅',
  empty: 'Empty repo ✅',
  fresh: 'Fresh repo ✅',
  refused: 'Has other files ❌',
}

function Body(p: BodyProps) {
  const { step } = p
  const [ack, setAck] = useState(false)
  const [creating, setCreating] = useState(false)
  const [returned, setReturned] = useState(false)
  const [choices, setChoices] = useState<Record<string, Choice>>({})

  // "Create a new repo" guide: coming back to this tab after opening GitHub ticks step 2.
  useEffect(() => {
    if (!creating || returned) return
    const onFocus = () => setReturned(true)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [creating, returned])

  if (step.name === 'loading') return <p role="status">{step.text}</p>

  if (step.name === 'naming')
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          p.onName(String(new FormData(e.currentTarget).get('name') ?? ''))
        }}
      >
        <label htmlFor="sync-ws-name">Name this workspace first?</label>
        <input
          id="sync-ws-name"
          name="name"
          placeholder="e.g. Placement Prep"
          maxLength={200}
          autoFocus
        />
        <p className="muted">
          The name becomes its folder name in your GitHub repo. You can skip
          this and keep “Untitled workspace”.
        </p>
        <div className="modal-actions">
          <button type="button" onClick={() => p.onName(null)}>
            Skip
          </button>
          <button type="submit" className="primary">
            Continue
          </button>
        </div>
      </form>
    )

  if (step.name === 'connect')
    return (
      <>
        <p>
          Saving to GitHub is optional. It keeps a copy of “{p.workspaceName}”
          in a repo you own, for backup, other devices and history.
        </p>
        <p>
          The app asks GitHub for access to{' '}
          <strong>only the repos you choose</strong>, and writes only inside its
          own folders there.
        </p>
        <p className="help-heading">What happens next</p>
        <ol className="steps">
          <li>GitHub asks you to sign in and approve {APP_NAME}.</li>
          <li>You come back here by yourself.</li>
          <li>
            You choose a repo, or create one. Nothing is saved until you click{' '}
            <strong>Push</strong>.
          </li>
        </ol>
        <div className="modal-actions">
          <button onClick={p.onClose}>Not now</button>
          <button className="primary" onClick={p.onConnect}>
            Connect GitHub
          </button>
        </div>
      </>
    )

  if (step.name === 'pick')
    return (
      <>
        {step.repos.length ? (
          <ul className="repo-list" aria-label="Your repos">
            {step.repos.map((r) => {
              const full = `${r.owner}/${r.name}`
              return (
                <li key={full}>
                  <span className="repo-name">{full}</span>
                  {step.added.includes(full) && (
                    <span className="badge">Just added</span>
                  )}
                  <span className="badge">
                    {r.private ? 'Private' : 'Public'}
                  </span>
                  <span className="safety">
                    {r.safety ? SAFETY_LABEL[r.safety.status] : 'Checking…'}
                  </span>
                  <button
                    disabled={!r.safety || r.safety.status === 'refused'}
                    onClick={() => p.onChoose(r)}
                    aria-label={`Use ${full}`}
                    title={
                      r.safety?.status === 'refused'
                        ? r.safety.reason
                        : undefined
                    }
                  >
                    Use
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p>The app can't see any of your repos yet. Follow one of these:</p>
        )}
        <p className="help-heading">
          {step.repos.length ? 'Want a different repo?' : 'Choose a way'}
        </p>
        <div className="repo-paths">
          <section className="repo-path" aria-labelledby="path-existing">
            <h3 id="path-existing">Use a repo you already have</h3>
            <ol className="steps">
              <li>
                Click <strong>Give {APP_NAME} access</strong>. GitHub opens in
                this tab.
              </li>
              <li>
                Choose <strong>Only select repositories</strong>, pick the repo,
                and click <strong>Save</strong>.
              </li>
              <li>
                You come back here and the repo is in the list. It must be
                empty, or already used by {APP_NAME}.
              </li>
            </ol>
            <button
              className={creating || !step.repos.length ? 'primary' : undefined}
              onClick={p.onManageAccess}
            >
              Give {APP_NAME} access
            </button>
          </section>
          <section className="repo-path" aria-labelledby="path-new">
            <h3 id="path-new">Create a new repo</h3>
            <ol className="steps">
              <li className={creating ? 'done' : undefined}>
                Click <strong>Create new repo</strong>. GitHub opens in a new
                tab, already filled in as private.
              </li>
              <li className={returned ? 'done' : undefined}>
                Click <strong>Create repository</strong> there, then close that
                tab and come back to this one.
              </li>
              <li>
                Click <strong>Give {APP_NAME} access</strong> and tick the new
                repo. You come back here ready to save.
              </li>
            </ol>
            <a
              className="button"
              href={NEW_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setCreating(true)}
            >
              Create new repo
            </a>
          </section>
        </div>
        {creating && (
          <p role="status">
            {returned
              ? `Welcome back. Now click Give ${APP_NAME} access and tick the repo you created.`
              : 'GitHub opened in a new tab. Create the repo there, then come back to this tab.'}
          </p>
        )}
        <p className="muted">
          Repos that already contain other files can’t be used, to protect your
          projects. If the app has access to all your repos, a new repo shows up
          here by itself.
        </p>
        <div className="modal-actions">
          <button onClick={p.onDisconnect}>Disconnect GitHub</button>
        </div>
      </>
    )

  if (step.name === 'public')
    return (
      <>
        <p role="alert">
          <strong>
            {step.link.repoOwner}/{step.link.repoName}
          </strong>{' '}
          is public. Anyone can see these pages, their notes and their images.
        </p>
        <label className="row">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
          />{' '}
          I understand
        </label>
        <div className="modal-actions">
          <button onClick={p.onCancelPublic}>Cancel</button>
          <button
            className="primary"
            disabled={!ack}
            onClick={() => p.onAcknowledge(step.link)}
          >
            Continue
          </button>
        </div>
      </>
    )

  if (step.name === 'conflicts')
    return (
      <>
        <p>
          These pages changed on GitHub since your last sync (for example, on
          another device). Choose what to keep:
        </p>
        <ul className="conflict-list" aria-label="Pages changed on both sides">
          {step.plan.conflicts.map((c) => (
            <li key={c.slug}>
              <strong>{c.title}</strong>
              <div
                className="row"
                role="radiogroup"
                aria-label={`Keep which version of ${c.title}`}
              >
                {(
                  [
                    ['mine', 'Keep mine'],
                    ['github', 'Keep GitHub’s'],
                    ['both', 'Keep both'],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name={`conflict-${c.slug}`}
                      checked={(choices[c.slug] ?? 'both') === value}
                      onChange={() =>
                        setChoices((s) => ({ ...s, [c.slug]: value }))
                      }
                    />{' '}
                    {label}
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="modal-actions">
          <button onClick={p.onClose}>Cancel</button>
          <button
            className="primary"
            onClick={() => p.onResolve(step.link, step.plan, choices)}
          >
            Continue
          </button>
        </div>
      </>
    )

  if (step.name === 'preview') {
    const count = (k: string) =>
      step.plan.changes.filter((c) => c.kind === k).length
    return (
      <>
        <p>
          Ready to save “{p.workspaceName}” to{' '}
          <strong>
            {step.link.repoOwner}/{step.link.repoName}
          </strong>{' '}
          ({step.link.branch}) as one commit:
        </p>
        <p className="sync-counts" role="status">
          {count('add')} added · {count('modify')} changed · {count('delete')}{' '}
          deleted
          {step.plan.renames.length
            ? ` · ${step.plan.renames.length} renamed`
            : ''}
        </p>
        {step.secrets.length > 0 && (
          <div role="alert" className="sync-warning">
            <p>
              These pages contain text that looks like a password, key or token.
              Remove it before saving unless you meant to:
            </p>
            <ul aria-label="Pages that may contain secrets">
              {step.secrets.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        )}
        {step.plan.renames.map((r) => (
          <p key={r.from} className="muted">
            Moved: {r.from} → {r.to}
          </p>
        ))}
        <details>
          <summary>Files</summary>
          <ul className="file-list">
            {step.plan.changes.map((c) => (
              <li key={c.path}>
                <span className={`change ${c.kind}`}>{c.kind}</span> {c.path}
              </li>
            ))}
          </ul>
        </details>
        <div className="modal-actions">
          <button onClick={p.onChangeRepo}>Use a different repo</button>
          <button onClick={p.onClose}>Cancel</button>
          <button
            className="primary"
            onClick={() => p.onPush(step.link, step.plan, step.safety)}
          >
            Push
          </button>
        </div>
      </>
    )
  }

  if (step.name === 'done')
    return (
      <>
        {step.commitSha ? (
          <p role="status">
            Synced ✓{' '}
            <a
              href={`https://github.com/${step.link.repoOwner}/${step.link.repoName}/commit/${step.commitSha}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              View the commit
            </a>
          </p>
        ) : (
          <p role="status">
            Already up to date with {step.link.repoOwner}/{step.link.repoName}.
          </p>
        )}
        <div className="modal-actions">
          <button onClick={p.onChangeRepo}>Use a different repo</button>
          <button onClick={p.onDisconnect}>Disconnect GitHub</button>
          <button className="primary" onClick={p.onClose} autoFocus>
            Done
          </button>
        </div>
      </>
    )

  if (step.name === 'disconnected')
    return (
      <>
        {step.revoked ? (
          <p role="status">
            Disconnected. The app’s access token was revoked and removed from
            this browser.
          </p>
        ) : (
          <p role="alert">
            This browser is disconnected, but GitHub could not be reached to
            revoke the app’s access. Revoke it on GitHub to be sure.
          </p>
        )}
        <p>
          To remove the app from your repos completely,{' '}
          <a href={INSTALLATIONS_URL} target="_blank" rel="noopener noreferrer">
            uninstall it on GitHub
          </a>
          .
        </p>
      </>
    )

  return (
    <>
      <p role="alert">{step.message}</p>
      <div className="modal-actions">
        {step.kind === 'auth' && (
          <button className="primary" onClick={p.onConnect}>
            Reconnect GitHub
          </button>
        )}
        {step.kind === 'notFound' && (
          <button onClick={p.onManageAccess}>Give {APP_NAME} access</button>
        )}
        {(step.kind === 'refused' ||
          step.kind === 'notFound' ||
          step.kind === 'forbidden') && (
          <button onClick={p.onChangeRepo}>Choose another repo</button>
        )}
        <button onClick={p.onRetry}>Try again</button>
      </div>
    </>
  )
}
