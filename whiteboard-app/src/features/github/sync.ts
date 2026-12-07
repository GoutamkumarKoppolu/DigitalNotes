import { z } from 'zod'
import { APP_ID } from '../../config'
import { FORMAT_VERSION } from '../../format/schema'
import { workspaceDir, workspaceToFiles } from '../../format/serialize'
import { stableStringify } from '../../format/stableJson'
import { gitBlobSha } from '../../lib/gitBlob'
import { ZIP_LIMITS } from '../io/zip'
import { assertWritablePath } from '../../security/pathGuard'
import type { Asset, Link, Page, Workspace } from '../../storage/db'
import { GitHubError, type GitHub } from './client'
import { openLink } from './openLink'
import { rootReadme, workspaceReadme } from './readme'

// Spec §10.3–10.8. Reads only the root listing, .whiteboard/ and workspaces/ (SEC-03);
// writes one commit per sync, never force-pushes, never touches another branch (SEC-02).

const enc = new TextEncoder()
const dec = new TextDecoder()
const toB64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const fromB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0))
const repoPath = (o: string, r: string) =>
  `/repos/${encodeURIComponent(o)}/${encodeURIComponent(r)}`
const MARKER = '.whiteboard/repo.json'
const FRESH_FILES = new Set([
  'README.md',
  'LICENSE',
  '.gitignore',
  '.gitattributes',
])

// ---------- remote data shapes (validated: SEC-08) ----------
const repoSchema = z.object({
  name: z.string(),
  owner: z.object({ login: z.string() }),
  private: z.boolean(),
  default_branch: z.string().min(1),
})
const installations = z.object({
  installations: z.array(z.object({ id: z.number() })),
})
const repositories = z.object({ repositories: z.array(repoSchema) })
const rootListing = z.array(z.object({ name: z.string(), type: z.string() }))
const fileContent = z.object({
  content: z.string(),
  encoding: z.literal('base64'),
})
const markerSchema = z.object({
  app: z.literal(APP_ID),
  formatVersion: z.number().int().min(1),
})
const refSchema = z.object({ object: z.object({ sha: z.string() }) })
const treeSchema = z.object({
  sha: z.string(),
  tree: z.array(
    z.object({
      path: z.string(),
      type: z.string(),
      sha: z.string(),
      size: z.number().optional(),
    }),
  ),
})
const shaSchema = z.object({ sha: z.string() })
const blobSchema = z.object({
  content: z.string(),
  encoding: z.literal('base64'),
})

export interface RepoInfo {
  owner: string
  name: string
  private: boolean
  defaultBranch: string
  installationId: number
}

/** F-GH-02: only repos the user granted to the app on GitHub's own screen. */
export async function listGrantedRepos(gh: GitHub): Promise<RepoInfo[]> {
  const { installations: list } = installations.parse(
    await gh.request('GET', '/user/installations'),
  )
  const repos: RepoInfo[] = []
  for (const { id } of list) {
    const res = repositories.parse(
      await gh.request(
        'GET',
        `/user/installations/${id}/repositories?per_page=100`,
      ),
    )
    for (const r of res.repositories)
      repos.push({
        owner: r.owner.login,
        name: r.name,
        private: r.private,
        defaultBranch: r.default_branch,
        installationId: id,
      })
  }
  return repos.sort((a, b) =>
    `${a.owner}/${a.name}`.localeCompare(`${b.owner}/${b.name}`),
  )
}

/** SEC-14: read fresh before every sync; a repo can be made public after it was linked. */
export async function repoIsPrivate(gh: GitHub, owner: string, name: string) {
  return repoSchema.parse(await gh.request('GET', repoPath(owner, name)))
    .private
}

export type Safety =
  | { status: 'marker'; hasReadme: boolean }
  | { status: 'empty'; hasReadme: false }
  | { status: 'fresh'; hasReadme: boolean }
  | { status: 'refused'; reason: string }

export const REFUSED_MESSAGE =
  'This repo already contains other files. To protect your projects, choose an empty repo or create a new one.'

/** Spec §10.4 / SEC-04. */
export async function checkRepo(
  gh: GitHub,
  owner: string,
  name: string,
): Promise<Safety> {
  let root
  try {
    root = rootListing.parse(
      await gh.request('GET', `${repoPath(owner, name)}/contents/`),
    )
  } catch (e) {
    if (e instanceof GitHubError && e.kind === 'notFound')
      return { status: 'empty', hasReadme: false }
    throw e
  }
  const names = root.map((e) => e.name)
  const hasReadme = names.includes('README.md')
  if (names.includes('.whiteboard')) {
    try {
      const file = fileContent.parse(
        await gh.request('GET', `${repoPath(owner, name)}/contents/${MARKER}`),
      )
      markerSchema.parse(JSON.parse(dec.decode(fromB64(file.content))))
      return { status: 'marker', hasReadme }
    } catch (e) {
      if (e instanceof GitHubError && e.kind !== 'notFound') throw e
      return {
        status: 'refused',
        reason:
          'This repo has an invalid .whiteboard/repo.json, so the app will not write to it.',
      }
    }
  }
  if (names.every((n) => FRESH_FILES.has(n)))
    return { status: 'fresh', hasReadme }
  return { status: 'refused', reason: REFUSED_MESSAGE }
}

const markerBytes = () =>
  enc.encode(
    stableStringify({
      app: APP_ID,
      formatVersion: FORMAT_VERSION,
      createdAt: new Date().toISOString(),
    }),
  )

const TOO_BIG = new GitHubError(
  'other',
  'This repo holds more or bigger files than the app can safely open.',
)

/**
 * The blobs at a commit (GitHub resolves a commit sha to its tree), plus the tree's own sha.
 * Walks level by level so only the root listing and our own folders are read (SEC-03), and
 * refuses before downloading anything over the import limits (SEC-08).
 */
async function readTree(
  gh: GitHub,
  owner: string,
  name: string,
  commitSha: string,
): Promise<{ treeSha: string; files: Record<string, string> }> {
  const base = repoPath(owner, name)
  const out: Record<string, string> = {}
  let total = 0
  const walk = async (sha: string, prefix: string) => {
    const level = treeSchema.parse(
      await gh.request('GET', `${base}/git/trees/${sha}`),
    )
    for (const e of level.tree) {
      const path = prefix + e.path
      if (e.type === 'blob') {
        const size = e.size ?? 0
        total += size
        if (
          size > ZIP_LIMITS.entryBytes ||
          total > ZIP_LIMITS.totalBytes ||
          Object.keys(out).length >= ZIP_LIMITS.entries
        )
          throw TOO_BIG
        out[path] = e.sha
      } else if (
        e.type === 'tree' &&
        (path === 'workspaces' ||
          path === '.whiteboard' ||
          path.startsWith('workspaces/'))
      )
        await walk(e.sha, `${path}/`)
    }
    return level.sha
  }
  return { treeSha: await walk(commitSha, ''), files: out }
}

async function readBlob(gh: GitHub, owner: string, name: string, sha: string) {
  return fromB64(
    blobSchema.parse(
      await gh.request('GET', `${repoPath(owner, name)}/git/blobs/${sha}`),
    ).content,
  )
}

export interface LocalWorkspace {
  workspace: Workspace
  pages: Page[]
  assets: Map<string, Asset>
  previews: Record<string, string>
}

export interface Change {
  path: string
  kind: 'add' | 'modify' | 'delete'
}

export interface SyncPlan {
  headSha: string | null
  treeSha: string | null
  files: Record<string, Uint8Array> // everything we would write
  shas: Record<string, string> // git blob sha of each file
  changes: Change[]
  renames: { from: string; to: string }[]
  conflicts: { pageId: string | null; slug: string; title: string }[]
  remoteWorkspace: Record<string, string> // our workspace's files on GitHub: path -> sha
  pagesChanged: number
}

const pageSlugOf = (path: string, dir: string) =>
  path.startsWith(`${dir}/pages/`)
    ? path.slice(dir.length + 7).split('/')[0]
    : null

/** Spec §10.5 steps 3–7: everything up to the preview; nothing is written. */
export async function planSync(
  gh: GitHub,
  link: Link,
  local: LocalWorkspace,
  safety: Safety,
): Promise<SyncPlan> {
  if (safety.status === 'refused')
    throw new GitHubError('forbidden', safety.reason)
  const { workspace, pages, assets, previews } = local
  const dir = workspaceDir(workspace)
  const { repoOwner: o, repoName: r, branch } = link

  let headSha: string | null = null
  let treeSha: string | null = null
  let remote: Record<string, string> = {}
  if (safety.status !== 'empty') {
    headSha = refSchema.parse(
      await gh.request(
        'GET',
        `${repoPath(o, r)}/git/ref/heads/${encodeURIComponent(branch)}`,
      ),
    ).object.sha
    ;({ treeSha, files: remote } = await readTree(gh, o, r, headSha))
  }
  const remoteWorkspace = Object.fromEntries(
    Object.entries(remote).filter(([p]) => p.startsWith(`${dir}/`)),
  )

  const files = workspaceToFiles(workspace, pages, assets, previews)
  files[`${dir}/README.md`] = enc.encode(
    workspaceReadme(
      workspace,
      pages,
      new Set(Object.keys(previews)),
      openLink(location.origin, o, r, workspace.slug),
    ),
  )
  if (safety.status !== 'marker') files[MARKER] = markerBytes()
  if (!safety.hasReadme && !remote['README.md'])
    files['README.md'] = enc.encode(rootReadme(openLink(location.origin, o, r)))
  const shas: Record<string, string> = {}
  for (const [p, bytes] of Object.entries(files))
    shas[p] = await gitBlobSha(bytes)

  const changes: Change[] = []
  for (const p of Object.keys(files).sort()) {
    if (!(p in remote)) changes.push({ path: p, kind: 'add' })
    else if (remote[p] !== shas[p] && p !== MARKER && p !== 'README.md')
      changes.push({ path: p, kind: 'modify' })
  }
  for (const p of Object.keys(remoteWorkspace).sort())
    if (!(p in files)) changes.push({ path: p, kind: 'delete' })
  const realChanges = changes.filter(
    (c) =>
      !(c.path === MARKER && c.kind === 'add' && safety.status === 'marker'),
  )

  // Renames for the preview: a page folder that disappeared while one with the same page id appeared.
  const renames: SyncPlan['renames'] = []
  const remoteWsJson = remote[`${dir}/workspace.json`]
  let remoteIndex: { id: string; slug: string; title: string }[] = []
  if (remoteWsJson) {
    try {
      const parsed = z
        .object({
          pages: z.array(
            z.object({ id: z.string(), slug: z.string(), title: z.string() }),
          ),
        })
        .parse(JSON.parse(dec.decode(await readBlob(gh, o, r, remoteWsJson))))
      remoteIndex = parsed.pages
    } catch (e) {
      if (e instanceof GitHubError) throw e // unreadable index: no rename detection
    }
  }
  for (const page of pages) {
    const before = remoteIndex.find((p) => p.id === page.id)
    if (before && before.slug !== page.slug)
      renames.push({
        from: `${dir}/pages/${before.slug}`,
        to: `${dir}/pages/${page.slug}`,
      })
  }

  // Conflicts (spec §10.6): remote changed since our last sync AND differs from local.
  const baseline = link.lastSyncedBlobShas
  const remoteChangedSlugs = new Set<string>()
  if (headSha !== link.lastSyncedCommitSha) {
    for (const p of new Set([
      ...Object.keys(remoteWorkspace),
      ...Object.keys(baseline),
    ])) {
      if (remoteWorkspace[p] === baseline[p]) continue
      const slug = pageSlugOf(p, dir)
      if (slug) remoteChangedSlugs.add(slug)
    }
  }
  const conflicts: SyncPlan['conflicts'] = []
  for (const slug of remoteChangedSlugs) {
    const differs = Object.keys({ ...remoteWorkspace, ...files }).some(
      (p) =>
        pageSlugOf(p, dir) === slug &&
        (remoteWorkspace[p] ?? null) !== (p in files ? shas[p] : null),
    )
    if (!differs) continue
    const localPage = pages.find((p) => p.slug === slug)
    const remotePage = remoteIndex.find((p) => p.slug === slug)
    conflicts.push({
      pageId: localPage?.id ?? remotePage?.id ?? null,
      slug,
      title: localPage?.title ?? remotePage?.title ?? slug,
    })
  }

  const changedPages = new Set(
    realChanges.map((c) => pageSlugOf(c.path, dir)).filter(Boolean),
  )
  return {
    headSha,
    treeSha,
    files,
    shas,
    changes: realChanges,
    renames,
    conflicts,
    remoteWorkspace,
    pagesChanged: changedPages.size,
  }
}

export interface PushResult {
  commitSha: string
  link: Link
}

/** Spec §10.5 step 8: path guard → blobs → tree → commit → fast-forward ref. One commit. */
export async function pushSync(
  gh: GitHub,
  link: Link,
  workspace: Workspace,
  plan: SyncPlan,
  safety: Safety,
): Promise<PushResult> {
  if (safety.status === 'refused')
    throw new GitHubError('forbidden', safety.reason)
  const hasReadme = safety.hasReadme
  for (const c of plan.changes)
    assertWritablePath(c.path, workspace.slug, hasReadme) // any failure aborts
  const { repoOwner: o, repoName: r, branch } = link
  const base = repoPath(o, r)
  let { headSha, treeSha } = plan
  let changes = plan.changes

  if (safety.status === 'empty') {
    // The Git Data API fails on empty repos: initialise with the marker via the Contents API.
    assertWritablePath(MARKER, workspace.slug, false)
    await gh.request('PUT', `${base}/contents/${MARKER}`, {
      message: `Set up ${workspace.name} for InkVault`,
      content: toB64(plan.files[MARKER]),
      branch,
    })
    headSha = refSchema.parse(
      await gh.request(
        'GET',
        `${base}/git/ref/heads/${encodeURIComponent(branch)}`,
      ),
    ).object.sha
    treeSha = treeSchema.parse(
      await gh.request('GET', `${base}/git/trees/${headSha}`),
    ).sha
    changes = changes.filter((c) => c.path !== MARKER)
  }
  if (!headSha || !treeSha)
    throw new GitHubError('other', 'Could not read the repo. Try again.')

  const entries: {
    path: string
    mode: '100644'
    type: 'blob'
    sha: string | null
  }[] = []
  for (const c of changes) {
    if (c.kind === 'delete') {
      entries.push({ path: c.path, mode: '100644', type: 'blob', sha: null })
      continue
    }
    const created = shaSchema.parse(
      await gh.request('POST', `${base}/git/blobs`, {
        content: toB64(plan.files[c.path]),
        encoding: 'base64',
      }),
    )
    entries.push({
      path: c.path,
      mode: '100644',
      type: 'blob',
      sha: created.sha,
    })
  }
  const tree = shaSchema.parse(
    await gh.request('POST', `${base}/git/trees`, {
      base_tree: treeSha,
      tree: entries,
    }),
  )
  const n = plan.pagesChanged
  const commit = shaSchema.parse(
    await gh.request('POST', `${base}/git/commits`, {
      message: `Update ${workspace.name}: ${n} page${n === 1 ? '' : 's'} changed`,
      tree: tree.sha,
      parents: [headSha],
    }),
  )
  try {
    await gh.request(
      'PATCH',
      `${base}/git/refs/heads/${encodeURIComponent(branch)}`,
      { sha: commit.sha, force: false },
    )
  } catch (e) {
    if (e instanceof GitHubError && e.kind === 'conflict')
      throw new GitHubError(
        'conflict',
        'GitHub changed while syncing. Nothing was saved there; sync again to retry.',
      )
    throw e
  }
  const dir = `${workspaceDir(workspace)}/`
  const lastSyncedBlobShas = Object.fromEntries(
    Object.entries(plan.shas).filter(([p]) => p.startsWith(dir)),
  )
  return {
    commitSha: commit.sha,
    link: { ...link, lastSyncedCommitSha: commit.sha, lastSyncedBlobShas },
  }
}

/** F-GH-06: workspaces found in a repo (by their workspace.json). */
export async function listRemoteWorkspaces(
  gh: GitHub,
  link: Pick<Link, 'repoOwner' | 'repoName' | 'branch'>,
) {
  const { repoOwner: o, repoName: r, branch } = link
  const head = refSchema.parse(
    await gh.request(
      'GET',
      `${repoPath(o, r)}/git/ref/heads/${encodeURIComponent(branch)}`,
    ),
  ).object.sha
  const { files: tree } = await readTree(gh, o, r, head)
  const out: { slug: string; name: string; id: string }[] = []
  for (const [path, sha] of Object.entries(tree)) {
    const m = /^workspaces\/([a-z0-9-]+)\/workspace\.json$/.exec(path)
    if (!m) continue
    try {
      const ws = z
        .object({ id: z.string(), name: z.string() })
        .parse(JSON.parse(dec.decode(await readBlob(gh, o, r, sha))))
      out.push({ slug: m[1], name: ws.name, id: ws.id })
    } catch (e) {
      if (e instanceof GitHubError) throw e // a broken workspace.json is skipped, not fatal
    }
  }
  return {
    headSha: head,
    tree,
    workspaces: out.sort((a, b) => a.name.localeCompare(b.name)),
  }
}

/** Download one workspace folder's files (validated later by filesToWorkspace). */
export async function downloadWorkspace(
  gh: GitHub,
  link: Pick<Link, 'repoOwner' | 'repoName'>,
  tree: Record<string, string>,
  slug: string,
): Promise<{
  files: Record<string, Uint8Array>
  shas: Record<string, string>
}> {
  const files: Record<string, Uint8Array> = {}
  const shas: Record<string, string> = {}
  for (const [path, sha] of Object.entries(tree)) {
    if (!path.startsWith(`workspaces/${slug}/`)) continue
    files[path] = await readBlob(gh, link.repoOwner, link.repoName, sha)
    shas[path] = sha
  }
  return { files, shas }
}

/** One page folder from GitHub (for "Keep GitHub's" / "Keep both" in a conflict). */
export async function downloadPage(
  gh: GitHub,
  link: Pick<Link, 'repoOwner' | 'repoName'>,
  remoteWorkspace: Record<string, string>,
  pageDir: string,
): Promise<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = {}
  for (const [path, sha] of Object.entries(remoteWorkspace))
    if (path.startsWith(`${pageDir}/`))
      files[path] = await readBlob(gh, link.repoOwner, link.repoName, sha)
  return files
}

const historySchema = z.array(
  z.object({
    sha: z.string(),
    commit: z.object({
      message: z.string(),
      author: z.object({ date: z.string() }).nullable(),
    }),
  }),
)

/** F-GH-12: commits that changed this page (newest first). */
export async function listPageHistory(
  gh: GitHub,
  link: Pick<Link, 'repoOwner' | 'repoName' | 'branch'>,
  pageJsonPath: string,
) {
  const res = historySchema.parse(
    await gh.request(
      'GET',
      `${repoPath(link.repoOwner, link.repoName)}/commits?path=${encodeURIComponent(pageJsonPath)}&sha=${encodeURIComponent(link.branch)}&per_page=30`,
    ),
  )
  return res.map((c) => ({
    sha: c.sha,
    message: c.commit.message.split('\n')[0],
    date: c.commit.author?.date ?? '',
  }))
}

/** A page folder exactly as it was at a commit: files ready for validatePage / asset checks. */
export async function readPageAt(
  gh: GitHub,
  link: Pick<Link, 'repoOwner' | 'repoName'>,
  commitSha: string,
  pageDir: string,
) {
  const { files: tree } = await readTree(
    gh,
    link.repoOwner,
    link.repoName,
    commitSha,
  )
  const files: Record<string, Uint8Array> = {}
  for (const [path, sha] of Object.entries(tree))
    if (path.startsWith(`${pageDir}/`) && !path.endsWith('preview.svg'))
      files[path] = await readBlob(gh, link.repoOwner, link.repoName, sha)
  return files
}
