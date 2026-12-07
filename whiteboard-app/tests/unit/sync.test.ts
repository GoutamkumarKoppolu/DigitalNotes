import { setupServer } from 'msw/node'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest'
import { APP_ID } from '../../src/config'
import { emptyCanvas } from '../../src/format/schema'
import { filesToWorkspace } from '../../src/format/serialize'
import { stableStringify } from '../../src/format/stableJson'
import {
  createGitHub,
  GitHubError,
  type GitHub,
} from '../../src/features/github/client'
import {
  checkRepo,
  downloadWorkspace,
  listGrantedRepos,
  listPageHistory,
  listRemoteWorkspaces,
  planSync,
  pushSync,
  readPageAt,
  REFUSED_MESSAGE,
  type LocalWorkspace,
} from '../../src/features/github/sync'
import { db, type Link } from '../../src/storage/db'
import * as repo from '../../src/storage/repo'
import { auditRequests } from '../mocks/github/allowlist'
import { createFakeGitHub } from '../mocks/github/fakeGitHub'

const server = setupServer()
let fake = createFakeGitHub()
let tokenCalls: boolean[] = []
let gh: GitHub
const dec = new TextDecoder()
const marker = stableStringify({
  app: APP_ID,
  formatVersion: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
})

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterAll(() => server.close())
beforeEach(async () => {
  await db.delete()
  await db.open()
  fake = createFakeGitHub()
  server.resetHandlers(...fake.handlers)
  tokenCalls = []
  currentBranch = 'main'
  gh = createGitHub(async (force) => {
    tokenCalls.push(!!force)
    return 'ghu_TEST_ACCESS_TOKEN_0001'
  })
})
afterEach(() => {
  // GH-16: every request in every test is on the allowlist.
  const slugs = ['placement-prep', 'ml-course', 'cloud-course', 'empty-ws']
  expect(
    auditRequests(fake.requests, {
      branch: currentBranch,
      workspaceSlugs: slugs,
    }),
  ).toEqual([])
})

let currentBranch = 'main'
const writes = () => fake.requests.filter((r) => r.method !== 'GET')
const headFiles = (name: string) => Object.keys(fake.readHead(name)).sort()
const text = (name: string, path: string) =>
  dec.decode(fake.readHead(name)[path])

async function localWorkspace(
  name: string,
  pages: string[] = [],
): Promise<LocalWorkspace> {
  const { workspace } = await repo.createWorkspace(name)
  for (const title of pages) await repo.addPage(workspace.id, title)
  return reload(workspace.id)
}
async function reload(id: string): Promise<LocalWorkspace> {
  const workspace = await db.workspaces.get(id)
  if (!workspace) throw new Error('missing')
  return {
    workspace,
    pages: await repo.listPages(id),
    assets: new Map(),
    previews: {},
  }
}
const linkFor = (
  ws: LocalWorkspace,
  fullName: string,
  branch = 'main',
): Link => {
  const [repoOwner, repoName] = fullName.split('/')
  return {
    workspaceId: ws.workspace.id,
    repoOwner,
    repoName,
    branch,
    installationId: 1,
    lastSyncedCommitSha: null,
    lastSyncedBlobShas: {},
  }
}

/** Plan + push like the Sync button does; returns the updated link. */
async function sync(ws: LocalWorkspace, link: Link) {
  const safety = await checkRepo(gh, link.repoOwner, link.repoName)
  const plan = await planSync(gh, link, ws, safety)
  if (!plan.changes.length) return { link, plan, pushed: false }
  const result = await pushSync(gh, link, ws.workspace, plan, safety)
  return { link: result.link, plan, pushed: true, commit: result.commitSha }
}

describe('repos and safety (GH-02, GH-03)', () => {
  test('lists only granted repos with privacy and default branch', async () => {
    await fake.addRepo('priya/notes', { files: { 'README.md': '# notes\n' } })
    await fake.addRepo('priya/secret', { files: { 'a.txt': 'x' } })
    await fake.addRepo('priya/public', {
      private: false,
      defaultBranch: 'trunk',
      files: { 'README.md': 'x' },
    })
    fake.grant(7, 'priya/notes')
    fake.grant(7, 'priya/public')
    const repos = await listGrantedRepos(gh)
    expect(
      repos.map((r) => [
        `${r.owner}/${r.name}`,
        r.private,
        r.defaultBranch,
        r.installationId,
      ]),
    ).toEqual([
      ['priya/notes', true, 'main', 7],
      ['priya/public', false, 'trunk', 7],
    ])
  })

  test.each([
    ['empty', undefined, 'empty'],
    ['readme-only', { 'README.md': '# hi' }, 'fresh'],
    [
      'fresh-with-license',
      { 'README.md': 'x', LICENSE: 'MIT', '.gitignore': 'node_modules' },
      'fresh',
    ],
    [
      'marker',
      { '.whiteboard/repo.json': marker, 'workspaces/a/workspace.json': '{}' },
      'marker',
    ],
    [
      'marker-plus-other-files',
      { '.whiteboard/repo.json': marker, 'docs/notes.txt': 'mine' },
      'marker',
    ],
    ['code-repo', { 'src/index.ts': '', 'package.json': '{}' }, 'refused'],
    ['fake-workspaces', { 'workspaces/a/workspace.json': '{}' }, 'refused'],
    ['bad-marker', { '.whiteboard/repo.json': '{not json' }, 'refused'],
    [
      'other-app-marker',
      {
        '.whiteboard/repo.json': stableStringify({
          app: 'someone-else',
          formatVersion: 1,
        }),
      },
      'refused',
    ],
  ])('%s → %s', async (name, files, status) => {
    await fake.addRepo(`t/${name}`, files ? { files } : {})
    const safety = await checkRepo(gh, 't', name)
    expect(safety.status).toBe(status)
    if (name === 'code-repo' && safety.status === 'refused')
      expect(safety.reason).toBe(REFUSED_MESSAGE)
  })

  test('a refused repo can be neither planned nor pushed', async () => {
    await fake.addRepo('t/code', { files: { 'src/a.ts': '' } })
    const ws = await localWorkspace('Placement Prep')
    const safety = await checkRepo(gh, 't', 'code')
    await expect(
      planSync(gh, linkFor(ws, 't/code'), ws, safety),
    ).rejects.toThrow(REFUSED_MESSAGE)
    await expect(
      pushSync(gh, linkFor(ws, 't/code'), ws.workspace, {} as never, safety),
    ).rejects.toThrow(REFUSED_MESSAGE)
    expect(writes()).toEqual([])
  })
})

describe('sync (spec §10.5)', () => {
  test('P1-07 first sync to a README-only private repo, then "already up to date" (GH-07, GH-15)', async () => {
    await fake.addRepo('priya/notes', {
      files: { 'README.md': '# My notes\n' },
    })
    const ws = await localWorkspace('Placement Prep', ['Arrays'])
    const first = await sync(ws, linkFor(ws, 'priya/notes'))
    expect(first.pushed).toBe(true)
    expect(
      writes().filter((r) => r.path.endsWith('/git/commits')),
    ).toHaveLength(1)
    const changed = headFiles('priya/notes').filter((p) => p !== 'README.md')
    expect(
      changed.every(
        (p) =>
          p === '.whiteboard/repo.json' ||
          p.startsWith('workspaces/placement-prep/'),
      ),
    ).toBe(true)
    expect(text('priya/notes', 'README.md')).toBe('# My notes\n') // root README untouched
    expect(
      text('priya/notes', 'workspaces/placement-prep/README.md'),
    ).toContain('[Arrays](pages/arrays/page.json)')
    expect(first.link.lastSyncedCommitSha).toBeTruthy()

    const before = fake.requests.length
    const again = await sync(ws, first.link)
    expect(again.pushed).toBe(false)
    expect(
      fake.requests.slice(before).filter((r) => r.method !== 'GET'),
    ).toEqual([]) // no blob/tree/commit/ref calls
  })

  test('GH-05 the preview matches what is pushed; GH-06 other files survive byte-identical', async () => {
    await fake.addRepo('meera/courses', {
      files: {
        '.whiteboard/repo.json': marker,
        'docs/notes.txt': 'my own file\n',
      },
    })
    const ws = await localWorkspace('ML Course', [
      'Gradient Descent',
      'Loss Functions',
    ])
    const before = new Set(headFiles('meera/courses'))
    const { plan } = await sync(ws, linkFor(ws, 'meera/courses'))
    const after = headFiles('meera/courses')
    expect(after.filter((p) => !before.has(p)).sort()).toEqual(
      plan.changes
        .filter((c) => c.kind === 'add')
        .map((c) => c.path)
        .sort(),
    )
    expect(text('meera/courses', 'docs/notes.txt')).toBe('my own file\n')
    expect(plan.pagesChanged).toBe(3) // Untitled + 2
  })

  test('P3-05 an empty repo is initialised through the Contents API, then pushed; root README created', async () => {
    await fake.addRepo('meera/cloud-notes')
    const ws = await localWorkspace('Cloud Course')
    await sync(ws, linkFor(ws, 'meera/cloud-notes'))
    expect(
      fake.requests.some(
        (r) =>
          r.method === 'PUT' &&
          r.path.endsWith('/contents/.whiteboard/repo.json'),
      ),
    ).toBe(true)
    expect(headFiles('meera/cloud-notes')).toEqual([
      '.whiteboard/repo.json',
      'README.md',
      'workspaces/cloud-course/README.md',
      'workspaces/cloud-course/pages/untitled/page.json',
      'workspaces/cloud-course/workspace.json',
    ])
  })

  test('EC-04 a workspace with zero pages syncs to valid files', async () => {
    await fake.addRepo('t/empty', { files: { 'README.md': 'x' } })
    const { workspace, page } = await repo.createWorkspace('Empty WS')
    await repo.deletePage(page.id)
    const ws = await reload(workspace.id)
    await sync(ws, linkFor(ws, 't/empty'))
    expect(text('t/empty', 'workspaces/empty-ws/README.md')).toContain(
      '_No pages yet._',
    )
    expect(
      JSON.parse(text('t/empty', 'workspaces/empty-ws/workspace.json')).pages,
    ).toEqual([])
  })

  test('GH-14 a locally deleted page is removed, and only that folder', async () => {
    await fake.addRepo('priya/notes', { files: { 'README.md': 'x' } })
    const ws = await localWorkspace('Placement Prep', ['Arrays', 'Heaps'])
    const first = await sync(ws, linkFor(ws, 'priya/notes'))
    await repo.deletePage(ws.pages.find((p) => p.title === 'Heaps')?.id ?? '')
    const { plan } = await sync(await reload(ws.workspace.id), first.link)
    expect(
      plan.changes.filter((c) => c.kind === 'delete').map((c) => c.path),
    ).toEqual(['workspaces/placement-prep/pages/heaps/page.json'])
    expect(headFiles('priya/notes').some((p) => p.includes('/heaps/'))).toBe(
      false,
    )
    expect(headFiles('priya/notes').some((p) => p.includes('/arrays/'))).toBe(
      true,
    )
  })

  test('EC-05 a renamed page shows as a move; old folder removed, new one added in the same commit', async () => {
    await fake.addRepo('priya/notes', { files: { 'README.md': 'x' } })
    const ws = await localWorkspace('Placement Prep', ['Arrays'])
    const first = await sync(ws, linkFor(ws, 'priya/notes'))
    await repo.renamePage(ws.pages[1].id, 'Arrays and Strings')
    const commitsBefore = writes().filter((r) =>
      r.path.endsWith('/git/commits'),
    ).length
    const { plan } = await sync(await reload(ws.workspace.id), first.link)
    expect(plan.renames).toEqual([
      {
        from: 'workspaces/placement-prep/pages/arrays',
        to: 'workspaces/placement-prep/pages/arrays-and-strings',
      },
    ])
    expect(writes().filter((r) => r.path.endsWith('/git/commits')).length).toBe(
      commitsBefore + 1,
    )
    const files = headFiles('priya/notes')
    expect(files).toContain(
      'workspaces/placement-prep/pages/arrays-and-strings/page.json',
    )
    expect(files).not.toContain(
      'workspaces/placement-prep/pages/arrays/page.json',
    )
  })

  test('EC-07 uses the repo default branch (trunk)', async () => {
    currentBranch = 'trunk'
    await fake.addRepo('t/trunk', {
      defaultBranch: 'trunk',
      files: { 'README.md': 'x' },
    })
    const ws = await localWorkspace('Placement Prep')
    await sync(ws, linkFor(ws, 't/trunk', 'trunk'))
    expect(headFiles('t/trunk')).toContain(
      'workspaces/placement-prep/workspace.json',
    )
  })

  test('P3-04 two workspaces in one repo: each commit touches only its own folder', async () => {
    await fake.addRepo('meera/courses', {
      files: { '.whiteboard/repo.json': marker },
    })
    const ml = await localWorkspace('ML Course')
    const cloud = await localWorkspace('Cloud Course')
    const a = await sync(ml, linkFor(ml, 'meera/courses'))
    const b = await sync(cloud, linkFor(cloud, 'meera/courses'))
    const trees = fake.requests.filter(
      (r) => r.method === 'POST' && r.path.endsWith('/git/trees'),
    )
    const paths = (i: number) =>
      (trees[i].body as { tree: { path: string }[] }).tree.map((e) => e.path)
    // The first commit also creates the root README (the repo had none); the second does not.
    expect(
      paths(0)
        .filter((p) => p !== 'README.md')
        .every((p) => p.startsWith('workspaces/ml-course/')),
    ).toBe(true)
    expect(paths(0)).toContain('README.md')
    expect(
      paths(1).every((p) => p.startsWith('workspaces/cloud-course/')),
    ).toBe(true)
    expect(a.commit).not.toBe(b.commit)
    expect(
      headFiles('meera/courses').filter((p) =>
        p.startsWith('workspaces/ml-course/'),
      ).length,
    ).toBeGreaterThan(0)
  })

  test('SEC-03 the tree is walked folder by folder, never recursively and never into other folders', async () => {
    await fake.addRepo('t/huge', {
      truncateTrees: true,
      files: {
        '.whiteboard/repo.json': marker,
        'other/big.bin': 'x',
        'workspaces/placement-prep/workspace.json': '{}',
      },
    })
    const ws = await localWorkspace('Placement Prep')
    const { plan } = await sync(ws, linkFor(ws, 't/huge'))
    expect(
      plan.changes.find(
        (c) => c.path === 'workspaces/placement-prep/workspace.json',
      )?.kind,
    ).toBe('modify')
    expect(
      fake.requests.some(
        (r) => r.path.includes('/git/trees/') && r.path.includes('~other'),
      ),
    ).toBe(false) // never reads others' folders
    expect(fake.requests.some((r) => r.path.includes('recursive'))).toBe(false)
  })

  test('SEC-08 a file over the size limit in our folders is refused before any download', async () => {
    await fake.addRepo('t/bloated', {
      files: {
        '.whiteboard/repo.json': marker,
        'workspaces/placement-prep/pages/x/assets/big.png': 'x'.repeat(
          61 * 1024 * 1024,
        ),
      },
    })
    const ws = await localWorkspace('Placement Prep')
    await expect(sync(ws, linkFor(ws, 't/bloated'))).rejects.toMatchObject({
      message: expect.stringContaining('bigger files'),
    })
    expect(fake.requests.some((r) => r.path.includes('/git/blobs/'))).toBe(
      false,
    )
  })
})

describe('failures leave no partial commit (GH-08 … GH-11)', () => {
  async function setup() {
    await fake.addRepo('priya/notes', { files: { 'README.md': 'x' } })
    const ws = await localWorkspace('Placement Prep')
    return { ws, link: linkFor(ws, 'priya/notes') }
  }
  const refUpdates = () =>
    fake.requests.filter((r) => r.method === 'PATCH').length
  const head = () => fake.repos['priya/notes'].refs.main

  test('GH-08 ref moved during push: abort, then a retry makes exactly one commit', async () => {
    const { ws, link } = await setup()
    const start = head()
    fake.failNext({ method: 'PATCH', path: /git\/refs/, status: 422 })
    await expect(sync(ws, link)).rejects.toMatchObject({
      kind: 'conflict',
      message: expect.stringContaining('sync again'),
    })
    expect(head()).toBe(start)
    const retry = await sync(ws, link)
    expect(retry.pushed).toBe(true)
    expect(fake.repos['priya/notes'].commits[head()].parents).toEqual([start]) // one new commit on top
  })

  test('GH-09 expired token: one automatic refresh, then continue', async () => {
    const { ws, link } = await setup()
    fake.failNext({ method: 'GET', path: /\/contents\/$/, status: 401 })
    await sync(ws, link)
    expect(tokenCalls.filter(Boolean)).toHaveLength(1)
  })

  test('GH-09 refresh fails: "Reconnect GitHub", nothing written', async () => {
    const { link } = await setup()
    const noToken = createGitHub(async (force) =>
      force ? null : 'ghu_expired',
    )
    fake.failNext({ method: 'GET', path: /\/contents\/$/, status: 401 })
    await expect(
      checkRepo(noToken, link.repoOwner, link.repoName),
    ).rejects.toMatchObject({ kind: 'auth' })
    const always401 = createGitHub(async () => 'ghu_expired')
    fake.failNext({ method: 'GET', path: /\/contents\/$/, status: 401 })
    fake.failNext({ method: 'GET', path: /\/contents\/$/, status: 401 })
    await expect(
      checkRepo(always401, link.repoOwner, link.repoName),
    ).rejects.toThrow(/Reconnect GitHub/)
    expect(writes()).toEqual([])
  })

  test('GH-10 rate limited: message with reset time, no partial commit', async () => {
    const { ws, link } = await setup()
    const reset = String(Math.floor(Date.now() / 1000) + 600)
    fake.failNext({
      method: 'POST',
      path: /git\/trees/,
      status: 403,
      headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset },
    })
    await expect(sync(ws, link)).rejects.toMatchObject({
      kind: 'rate',
      message: expect.stringMatching(/Try again after/),
    })
    expect(refUpdates()).toBe(0)
  })

  test('GH-11 network drops mid-sync: no ref update; the retry makes one commit, not two', async () => {
    const { ws, link } = await setup()
    const start = head()
    fake.dropConnectionOn({ method: 'POST', path: /git\/commits/ })
    await expect(sync(ws, link)).rejects.toMatchObject({ kind: 'network' })
    expect(head()).toBe(start)
    await sync(ws, link)
    expect(fake.repos['priya/notes'].commits[head()].parents).toEqual([start])
  })

  test('EC-06 access revoked between syncs: 404 surfaces as not found, local data intact', async () => {
    const { ws, link } = await setup()
    fake.failNext({ method: 'GET', path: /\/contents\/$/, status: 404 })
    // A 404 on the root listing means "empty" to the safety check, so ask for the ref directly.
    fake.failNext({ method: 'GET', path: /git\/ref\/heads/, status: 404 })
    await expect(
      planSync(gh, link, ws, { status: 'fresh', hasReadme: true }),
    ).rejects.toMatchObject({ kind: 'notFound' })
    expect(await db.pages.count()).toBe(1)
  })

  test('other errors are reported in plain language', async () => {
    const { link } = await setup()
    fake.failNext({ method: 'GET', path: /\/contents\/$/, status: 403 })
    await expect(
      checkRepo(gh, link.repoOwner, link.repoName),
    ).rejects.toMatchObject({ kind: 'forbidden' })
    fake.failNext({ method: 'GET', path: /\/contents\/$/, status: 500 })
    await expect(
      checkRepo(gh, link.repoOwner, link.repoName),
    ).rejects.toMatchObject({ kind: 'other' })
    fake.failNext({ method: 'GET', path: /\/contents\/$/, status: 429 })
    await expect(checkRepo(gh, link.repoOwner, link.repoName)).rejects.toThrow(
      /a few minutes/,
    )
    const noToken = createGitHub(async () => null)
    await expect(checkRepo(noToken, 'a', 'b')).rejects.toBeInstanceOf(
      GitHubError,
    )
  })
})

describe('conflicts and a second device (spec §10.6, §10.8)', () => {
  test('P3-07 only the page edited on both devices is in conflict', async () => {
    await fake.addRepo('meera/courses', {
      files: { '.whiteboard/repo.json': marker },
    })
    const laptop = await localWorkspace('ML Course', [
      'Gradient Descent',
      'Loss Functions',
    ])
    const synced = await sync(laptop, linkFor(laptop, 'meera/courses'))

    // The tablet opened the same workspace at this commit.
    const tabletLink = { ...synced.link }

    // Laptop edits Gradient Descent and syncs.
    const gd = laptop.pages.find((p) => p.title === 'Gradient Descent')
    await repo.savePage(gd?.id ?? '', { notesMarkdown: 'laptop edit' })
    const laptopAfter = await sync(
      await reload(laptop.workspace.id),
      synced.link,
    )
    expect(laptopAfter.pushed).toBe(true)

    // Tablet (stale) edits the same page and another one.
    await repo.savePage(gd?.id ?? '', { notesMarkdown: 'tablet edit' })
    const lf = laptop.pages.find((p) => p.title === 'Loss Functions')
    await repo.savePage(lf?.id ?? '', { notesMarkdown: 'tablet only' })
    const tablet = await reload(laptop.workspace.id)
    const plan = await planSync(
      gh,
      tabletLink,
      tablet,
      await checkRepo(gh, 'meera', 'courses'),
    )
    expect(plan.conflicts.map((c) => c.title)).toEqual(['Gradient Descent'])
  })

  test('P3-06 open from GitHub on another device: same content, link data to sync back', async () => {
    await fake.addRepo('meera/courses', {
      files: { '.whiteboard/repo.json': marker },
    })
    const laptop = await localWorkspace('ML Course', ['Gradient Descent'])
    await repo.savePage(laptop.pages[1].id, {
      notesMarkdown: '# GD\nlearning rate',
    })
    const synced = await sync(
      await reload(laptop.workspace.id),
      linkFor(laptop, 'meera/courses'),
    )

    const listed = await listRemoteWorkspaces(gh, {
      repoOwner: 'meera',
      repoName: 'courses',
      branch: 'main',
    })
    expect(listed.workspaces.map((w) => w.name)).toEqual(['ML Course'])
    expect(listed.headSha).toBe(synced.link.lastSyncedCommitSha)
    const { files, shas } = await downloadWorkspace(
      gh,
      { repoOwner: 'meera', repoName: 'courses' },
      listed.tree,
      'ml-course',
    )
    const imported = await filesToWorkspace(
      Object.fromEntries(
        Object.entries(files).filter(([p]) => !p.endsWith('README.md')),
      ),
    )
    expect(imported.pages.map((p) => [p.title, p.notes.markdown])).toEqual([
      ['Untitled', ''],
      ['Gradient Descent', '# GD\nlearning rate'],
    ])
    expect(shas).toEqual(synced.link.lastSyncedBlobShas)
  })

  test('remote-only pages (added on another device) are not silently deleted', async () => {
    await fake.addRepo('meera/courses', {
      files: { '.whiteboard/repo.json': marker },
    })
    const laptop = await localWorkspace('ML Course')
    const synced = await sync(laptop, linkFor(laptop, 'meera/courses'))
    // Another device adds "From Tablet" and syncs; this device still has the older link and
    // does not have that page.
    const remotePage = await repo.addPage(laptop.workspace.id, 'From Tablet')
    await sync(await reload(laptop.workspace.id), synced.link)
    await repo.deletePage(remotePage.id)
    const plan = await planSync(
      gh,
      synced.link,
      await reload(laptop.workspace.id),
      await checkRepo(gh, 'meera', 'courses'),
    )
    expect(plan.conflicts.map((c) => c.slug)).toContain('from-tablet')
  })

  test('canvas content round-trips through a sync and back', async () => {
    await fake.addRepo('t/r', { files: { 'README.md': 'x' } })
    const ws = await localWorkspace('Placement Prep')
    await repo.savePage(ws.pages[0].id, {
      canvas: { ...emptyCanvas(), elements: [{ id: 'a', type: 'rectangle' }] },
    })
    await sync(await reload(ws.workspace.id), linkFor(ws, 't/r'))
    const page = JSON.parse(
      text('t/r', 'workspaces/placement-prep/pages/untitled/page.json'),
    )
    expect(page.canvas.elements).toEqual([{ id: 'a', type: 'rectangle' }])
  })
})

describe('history (F-GH-12)', () => {
  test('P3-09 core: a page with three synced versions lists newest first and reads any of them back', async () => {
    await fake.addRepo('meera/courses', {
      files: { '.whiteboard/repo.json': marker },
    })
    const ws = await localWorkspace('ML Course', ['Neural Nets'])
    const nn = ws.pages[1]
    let link = linkFor(ws, 'meera/courses')
    for (const text of ['v1: perceptron', 'v2: backprop', 'v3: dropout']) {
      await repo.savePage(nn.id, { notesMarkdown: text })
      link = (await sync(await reload(ws.workspace.id), link)).link
    }
    const path = 'workspaces/ml-course/pages/neural-nets/page.json'
    const history = await listPageHistory(gh, link, path)
    expect(history).toHaveLength(3)
    expect(history[0].message).toMatch(/^Update ML Course/)
    expect(Date.parse(history[0].date)).toBeGreaterThan(
      Date.parse(history[2].date),
    )

    const oldest = await readPageAt(
      gh,
      link,
      history[2].sha,
      'workspaces/ml-course/pages/neural-nets',
    )
    expect(
      JSON.parse(new TextDecoder().decode(oldest[path])).notes.markdown,
    ).toBe('v1: perceptron')
    expect(Object.keys(oldest).some((p) => p.endsWith('preview.svg'))).toBe(
      false,
    )
  })
})
