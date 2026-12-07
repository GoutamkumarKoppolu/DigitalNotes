import { http, HttpResponse, type HttpHandler } from 'msw'
import { gitBlobSha } from '../../../src/lib/gitBlob'

// In-memory fake of the GitHub REST endpoints in the GH-16 allowlist (03-TEST-SCENARIOS §8.1).
// shortcut: trees are stored flat (path -> blob sha) and tree shas are not real git tree hashes;
// sub-trees are addressed as "<treeSha>~dir~subdir" for non-recursive listings. Fine for the app,
// which treats tree shas as opaque.

const API = 'https://api.github.com'

type Commit = {
  tree: string
  parents: string[]
  message: string
  date?: string
}
type Tree = Record<string, string> // path -> blob sha
export type FakeRepo = {
  owner: string
  name: string
  private: boolean
  defaultBranch: string
  refs: Record<string, string> // branch -> commit sha
  commits: Record<string, Commit>
  trees: Record<string, Tree>
  blobs: Record<string, Uint8Array>
  truncateTrees: boolean // huge-tree fixture: recursive listings come back truncated
}
export type RecordedRequest = { method: string; path: string; body: unknown }
type Fault = {
  method: string
  path: RegExp
  status?: number
  headers?: Record<string, string>
  drop?: boolean
}

const enc = new TextEncoder()
const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
const sha1 = async (bytes: Uint8Array) =>
  hex(await crypto.subtle.digest('SHA-1', bytes as BufferSource))
const toB64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
const fromB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0))

export { gitBlobSha }

export function createFakeGitHub() {
  const repos: Record<string, FakeRepo> = {}
  const installations: { id: number; repos: string[] }[] = []
  const requests: RecordedRequest[] = []
  const faults: Fault[] = []

  const repoOf = (o: unknown, r: unknown) => repos[`${String(o)}/${String(r)}`]
  const isEmpty = (repo: FakeRepo) => Object.keys(repo.refs).length === 0
  const notFound = () =>
    HttpResponse.json({ message: 'Not Found' }, { status: 404 })
  const emptyRepo = () =>
    HttpResponse.json({ message: 'Git Repository is empty.' }, { status: 409 })

  async function putBlob(repo: FakeRepo, bytes: Uint8Array) {
    const sha = await gitBlobSha(bytes)
    repo.blobs[sha] = bytes
    return sha
  }
  async function putTree(repo: FakeRepo, tree: Tree) {
    const sorted = Object.fromEntries(
      Object.entries(tree).sort(([a], [b]) => a.localeCompare(b)),
    )
    const sha = await sha1(enc.encode(`tree ${JSON.stringify(sorted)}`))
    repo.trees[sha] = sorted
    return sha
  }
  let clock = Date.parse('2026-01-01T00:00:00Z')
  async function putCommit(repo: FakeRepo, input: Commit) {
    clock += 60_000 // distinct, increasing commit times
    const commit = { ...input, date: new Date(clock).toISOString() }
    const sha = await sha1(enc.encode(`commit ${JSON.stringify(commit)}`))
    repo.commits[sha] = commit
    return sha
  }

  /** Test setup: add a repo, optionally with an initial commit holding `files`. */
  async function addRepo(
    fullName: string,
    opts: {
      private?: boolean
      defaultBranch?: string
      files?: Record<string, string | Uint8Array>
      truncateTrees?: boolean
    } = {},
  ) {
    const [owner, name] = fullName.split('/')
    const repo: FakeRepo = {
      owner,
      name,
      private: opts.private ?? true,
      defaultBranch: opts.defaultBranch ?? 'main',
      refs: {},
      commits: {},
      trees: {},
      blobs: {},
      truncateTrees: opts.truncateTrees ?? false,
    }
    repos[fullName] = repo
    if (opts.files) {
      const tree: Tree = {}
      for (const [path, content] of Object.entries(opts.files))
        tree[path] = await putBlob(
          repo,
          typeof content === 'string' ? enc.encode(content) : content,
        )
      repo.refs[repo.defaultBranch] = await putCommit(repo, {
        tree: await putTree(repo, tree),
        parents: [],
        message: 'Initial commit',
      })
    }
    return repo
  }

  /** Test helper: the files at the head of a branch. */
  function readHead(
    fullName: string,
    branch?: string,
  ): Record<string, Uint8Array> {
    const repo = repos[fullName]
    const head = repo.refs[branch ?? repo.defaultBranch]
    if (!head) return {}
    const tree = repo.trees[repo.commits[head].tree]
    return Object.fromEntries(
      Object.entries(tree).map(([p, sha]) => [p, repo.blobs[sha]]),
    )
  }

  function grant(installationId: number, fullName: string) {
    let inst = installations.find((i) => i.id === installationId)
    if (!inst) installations.push((inst = { id: installationId, repos: [] }))
    inst.repos.push(fullName)
  }

  const repoJson = (repo: FakeRepo) => ({
    id: Object.keys(repos).indexOf(`${repo.owner}/${repo.name}`) + 1,
    name: repo.name,
    full_name: `${repo.owner}/${repo.name}`,
    owner: { login: repo.owner },
    private: repo.private,
    default_branch: repo.defaultBranch,
  })

  const handlers: HttpHandler[] = [
    http.get(`${API}/user/installations`, () =>
      HttpResponse.json({
        total_count: installations.length,
        installations: installations.map((i) => ({ id: i.id })),
      }),
    ),
    http.get(`${API}/user/installations/:id/repositories`, ({ params }) => {
      const inst = installations.find((i) => i.id === Number(params.id))
      if (!inst) return notFound()
      return HttpResponse.json({
        total_count: inst.repos.length,
        repositories: inst.repos.map((n) => repoJson(repos[n])),
      })
    }),
    // History (F-GH-12): commits on a branch whose blob at `path` differs from its parent's.
    http.get(`${API}/repos/:o/:r/commits`, ({ params, request }) => {
      const repo = repoOf(params.o, params.r)
      if (!repo) return notFound()
      const url = new URL(request.url)
      const path = url.searchParams.get('path') ?? ''
      let sha: string | undefined =
        repo.refs[url.searchParams.get('sha') ?? repo.defaultBranch]
      const out: unknown[] = []
      while (sha) {
        const c: Commit = repo.commits[sha]
        const parent = c.parents[0]
        const here = repo.trees[c.tree][path]
        const before = parent
          ? repo.trees[repo.commits[parent].tree][path]
          : undefined
        if (here !== before)
          out.push({
            sha,
            commit: { message: c.message, author: { date: c.date ?? null } },
          })
        sha = parent
      }
      return HttpResponse.json(out)
    }),
    http.get(`${API}/repos/:o/:r`, ({ params }) => {
      const repo = repoOf(params.o, params.r)
      return repo ? HttpResponse.json(repoJson(repo)) : notFound()
    }),
    http.get(`${API}/repos/:o/:r/contents/*`, ({ params }) => {
      const repo = repoOf(params.o, params.r)
      if (!repo) return notFound()
      if (isEmpty(repo))
        return HttpResponse.json(
          { message: 'This repository is empty.' },
          { status: 404 },
        )
      const files = readHead(`${repo.owner}/${repo.name}`)
      const path = String(params[0] ?? '')
      if (path === '') {
        const top = new Map<string, 'file' | 'dir'>()
        for (const p of Object.keys(files)) {
          const [first, ...rest] = p.split('/')
          top.set(first, rest.length ? 'dir' : 'file')
        }
        return HttpResponse.json(
          [...top].map(([name, type]) => ({ name, path: name, type })),
        )
      }
      const bytes = files[path]
      if (!bytes) return notFound()
      return HttpResponse.json({
        type: 'file',
        path,
        encoding: 'base64',
        content: toB64(bytes),
      })
    }),
    http.put(`${API}/repos/:o/:r/contents/*`, async ({ params, request }) => {
      const repo = repoOf(params.o, params.r)
      if (!repo) return notFound()
      const path = String(params[0])
      const body = (await request.json()) as {
        message: string
        content: string
      }
      // Only used to initialise empty repos (spec §10.4).
      if (!isEmpty(repo))
        return HttpResponse.json(
          { message: 'fake: only empty-repo init supported' },
          { status: 422 },
        )
      const tree = await putTree(repo, {
        [path]: await putBlob(repo, fromB64(body.content)),
      })
      const sha = await putCommit(repo, {
        tree,
        parents: [],
        message: body.message,
      })
      repo.refs[repo.defaultBranch] = sha
      return HttpResponse.json({ commit: { sha } }, { status: 201 })
    }),
    http.get(`${API}/repos/:o/:r/git/ref/heads/*`, ({ params }) => {
      const repo = repoOf(params.o, params.r)
      if (!repo) return notFound()
      if (isEmpty(repo)) return emptyRepo()
      const sha = repo.refs[String(params[0])]
      return sha
        ? HttpResponse.json({
            ref: `refs/heads/${String(params[0])}`,
            object: { sha, type: 'commit' },
          })
        : notFound()
    }),
    http.get(`${API}/repos/:o/:r/git/commits/:sha`, ({ params }) => {
      const repo = repoOf(params.o, params.r)
      const c = repo?.commits[String(params.sha)]
      return c
        ? HttpResponse.json({
            sha: params.sha,
            tree: { sha: c.tree },
            parents: c.parents.map((sha) => ({ sha })),
            message: c.message,
          })
        : notFound()
    }),
    http.get(`${API}/repos/:o/:r/git/trees/:sha`, ({ params, request }) => {
      const repo = repoOf(params.o, params.r)
      if (!repo) return notFound()
      const sha = String(params.sha)
      const [given, ...dirParts] = sha.split('~')
      const dir = dirParts.join('/')
      // Like GitHub, a commit sha resolves to that commit's tree.
      const rootSha = repo.trees[given] ? given : repo.commits[given]?.tree
      const tree = rootSha ? repo.trees[rootSha] : undefined
      if (!rootSha || !tree) return notFound()
      const recursive =
        new URL(request.url).searchParams.get('recursive') === '1'
      if (recursive && !dir) {
        if (repo.truncateTrees)
          return HttpResponse.json({ sha: rootSha, tree: [], truncated: true })
        const all = Object.entries(tree).map(([path, s]) => ({
          path,
          mode: '100644',
          type: 'blob',
          sha: s,
          size: repo.blobs[s].length,
        }))
        return HttpResponse.json({ sha: rootSha, tree: all, truncated: false })
      }
      // One level: files directly in `dir`, plus its sub-directories as trees.
      const prefix = dir ? `${dir}/` : ''
      const level = new Map<
        string,
        { path: string; type: string; sha: string; mode: string; size?: number }
      >()
      for (const [path, s] of Object.entries(tree)) {
        if (!path.startsWith(prefix)) continue
        const [first, ...rest] = path.slice(prefix.length).split('/')
        level.set(
          first,
          rest.length
            ? {
                path: first,
                type: 'tree',
                sha: [rootSha, ...`${prefix}${first}`.split('/')].join('~'),
                mode: '040000',
              }
            : {
                path: first,
                type: 'blob',
                sha: s,
                mode: '100644',
                size: repo.blobs[s].length,
              },
        )
      }
      return HttpResponse.json({
        sha: dir ? sha : rootSha,
        tree: [...level.values()],
        truncated: false,
      })
    }),
    http.get(`${API}/repos/:o/:r/git/blobs/:sha`, ({ params }) => {
      const bytes = repoOf(params.o, params.r)?.blobs[String(params.sha)]
      return bytes
        ? HttpResponse.json({
            sha: params.sha,
            encoding: 'base64',
            content: toB64(bytes),
            size: bytes.length,
          })
        : notFound()
    }),
    http.post(`${API}/repos/:o/:r/git/blobs`, async ({ params, request }) => {
      const repo = repoOf(params.o, params.r)
      if (!repo) return notFound()
      if (isEmpty(repo)) return emptyRepo()
      const body = (await request.json()) as {
        content: string
        encoding: 'base64' | 'utf-8'
      }
      const bytes =
        body.encoding === 'base64'
          ? fromB64(body.content)
          : enc.encode(body.content)
      return HttpResponse.json(
        { sha: await putBlob(repo, bytes) },
        { status: 201 },
      )
    }),
    http.post(`${API}/repos/:o/:r/git/trees`, async ({ params, request }) => {
      const repo = repoOf(params.o, params.r)
      if (!repo) return notFound()
      if (isEmpty(repo)) return emptyRepo()
      const body = (await request.json()) as {
        base_tree?: string
        tree: { path: string; sha: string | null }[]
      }
      const deleted = new Set(
        body.tree.filter((e) => e.sha === null).map((e) => e.path),
      )
      const base = body.base_tree ? repo.trees[body.base_tree] : {}
      const tree: Tree = Object.fromEntries(
        Object.entries(base).filter(([path]) => !deleted.has(path)),
      )
      for (const e of body.tree) {
        if (e.sha === null) continue
        else if (!repo.blobs[e.sha])
          return HttpResponse.json(
            { message: 'BadObjectState' },
            { status: 422 },
          )
        else tree[e.path] = e.sha
      }
      return HttpResponse.json(
        { sha: await putTree(repo, tree) },
        { status: 201 },
      )
    }),
    http.post(`${API}/repos/:o/:r/git/commits`, async ({ params, request }) => {
      const repo = repoOf(params.o, params.r)
      if (!repo) return notFound()
      const body = (await request.json()) as {
        message: string
        tree: string
        parents: string[]
      }
      if (!repo.trees[body.tree])
        return HttpResponse.json({ message: 'Tree not found' }, { status: 422 })
      return HttpResponse.json(
        { sha: await putCommit(repo, body) },
        { status: 201 },
      )
    }),
    http.patch(
      `${API}/repos/:o/:r/git/refs/heads/*`,
      async ({ params, request }) => {
        const repo = repoOf(params.o, params.r)
        if (!repo) return notFound()
        const branch = String(params[0])
        const body = (await request.json()) as { sha: string; force?: boolean }
        const target = repo.commits[body.sha]
        if (!target || !repo.refs[branch])
          return HttpResponse.json(
            { message: 'Reference does not exist' },
            { status: 422 },
          )
        if (body.force !== false || !target.parents.includes(repo.refs[branch]))
          return HttpResponse.json(
            { message: 'Update is not a fast forward' },
            { status: 422 },
          )
        repo.refs[branch] = body.sha
        return HttpResponse.json({
          ref: `refs/heads/${branch}`,
          object: { sha: body.sha },
        })
      },
    ),
  ]

  // Record every request and apply injected faults before the real handlers run.
  const recorder = http.all(`${API}/*`, async ({ request }) => {
    const path = new URL(request.url).pathname + new URL(request.url).search
    const text = request.method === 'GET' ? '' : await request.clone().text()
    requests.push({
      method: request.method,
      path,
      body: text ? JSON.parse(text) : undefined,
    })
    const i = faults.findIndex(
      (f) => f.method === request.method && f.path.test(path),
    )
    if (i === -1) return undefined // fall through to the next matching handler
    const [fault] = faults.splice(i, 1)
    if (fault.drop) return HttpResponse.error()
    return HttpResponse.json(
      { message: 'injected fault' },
      { status: fault.status ?? 500, headers: fault.headers },
    )
  })

  return {
    handlers: [recorder, ...handlers],
    repos,
    requests,
    addRepo,
    grant,
    readHead,
    /** The next matching request returns `status` (with optional headers) instead of succeeding. */
    failNext: (f: {
      method: string
      path: RegExp
      status: number
      headers?: Record<string, string>
    }) => faults.push(f),
    /** The next matching request fails at the network level. */
    dropConnectionOn: (f: { method: string; path: RegExp }) =>
      faults.push({ ...f, drop: true }),
  }
}
