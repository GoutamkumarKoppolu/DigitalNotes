import { setupServer } from 'msw/node'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { createFakeGitHub, gitBlobSha } from '../mocks/github/fakeGitHub'

const API = 'https://api.github.com'
let gh = createFakeGitHub()
const server = setupServer()

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterAll(() => server.close())
beforeEach(() => {
  gh = createFakeGitHub()
  server.resetHandlers(...gh.handlers)
})

const call = (method: string, path: string, body?: unknown) =>
  fetch(API + path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
const json = async (method: string, path: string, body?: unknown) =>
  (await call(method, path, body)).json()
const b64 = (s: string) => btoa(s)

test('gitBlobSha matches `git hash-object`', async () => {
  expect(await gitBlobSha(new TextEncoder().encode('hello\n'))).toBe(
    'ce013625030ba8dba906f756967f9e9ca394464a',
  )
})

test('lists only granted repos', async () => {
  await gh.addRepo('priya/notes', { files: { 'README.md': '# notes\n' } })
  await gh.addRepo('priya/secret-code', { files: { 'src/index.ts': '' } })
  gh.grant(1, 'priya/notes')
  const { installations } = await json('GET', '/user/installations')
  const { repositories } = await json(
    'GET',
    `/user/installations/${installations[0].id}/repositories`,
  )
  expect(repositories.map((r: { full_name: string }) => r.full_name)).toEqual([
    'priya/notes',
  ])
})

test('one commit via blobs → trees → commits → refs, preserving other files', async () => {
  await gh.addRepo('meera/courses', {
    files: { 'README.md': '# hi\n', 'docs/notes.txt': 'mine\n' },
  })
  const head = (await json('GET', '/repos/meera/courses/git/ref/heads/main'))
    .object.sha
  const baseTree = (
    await json('GET', `/repos/meera/courses/git/commits/${head}`)
  ).tree.sha
  const blob = (
    await json('POST', '/repos/meera/courses/git/blobs', {
      content: b64('{}\n'),
      encoding: 'base64',
    })
  ).sha
  const tree = (
    await json('POST', '/repos/meera/courses/git/trees', {
      base_tree: baseTree,
      tree: [
        {
          path: '.whiteboard/repo.json',
          mode: '100644',
          type: 'blob',
          sha: blob,
        },
      ],
    })
  ).sha
  const commit = (
    await json('POST', '/repos/meera/courses/git/commits', {
      message: 'sync',
      tree,
      parents: [head],
    })
  ).sha
  expect(
    (
      await call('PATCH', '/repos/meera/courses/git/refs/heads/main', {
        sha: commit,
        force: false,
      })
    ).status,
  ).toBe(200)

  const files = gh.readHead('meera/courses')
  expect(Object.keys(files).sort()).toEqual([
    '.whiteboard/repo.json',
    'README.md',
    'docs/notes.txt',
  ])
  expect(new TextDecoder().decode(files['docs/notes.txt'])).toBe('mine\n')
  expect(
    (await json('GET', '/repos/meera/courses/contents/'))
      .map((e: { name: string }) => e.name)
      .sort(),
  ).toEqual(['.whiteboard', 'README.md', 'docs'])
})

test('rejects non-fast-forward and forced ref updates with 422', async () => {
  await gh.addRepo('a/b', { files: { 'README.md': 'x' } })
  const head = (await json('GET', '/repos/a/b/git/ref/heads/main')).object.sha
  const tree = (await json('GET', `/repos/a/b/git/commits/${head}`)).tree.sha
  const orphan = (
    await json('POST', '/repos/a/b/git/commits', {
      message: 'm',
      tree,
      parents: [],
    })
  ).sha
  const child = (
    await json('POST', '/repos/a/b/git/commits', {
      message: 'm',
      tree,
      parents: [head],
    })
  ).sha
  expect(
    (
      await call('PATCH', '/repos/a/b/git/refs/heads/main', {
        sha: orphan,
        force: false,
      })
    ).status,
  ).toBe(422)
  expect(
    (
      await call('PATCH', '/repos/a/b/git/refs/heads/main', {
        sha: child,
        force: true,
      })
    ).status,
  ).toBe(422)
})

test('empty repo: Git Data API 409, Contents API init works', async () => {
  await gh.addRepo('meera/cloud-notes')
  expect(
    (await call('GET', '/repos/meera/cloud-notes/git/ref/heads/main')).status,
  ).toBe(409)
  const put = await call(
    'PUT',
    '/repos/meera/cloud-notes/contents/.whiteboard/repo.json',
    { message: 'init', content: b64('{}\n') },
  )
  expect(put.status).toBe(201)
  expect(Object.keys(gh.readHead('meera/cloud-notes'))).toEqual([
    '.whiteboard/repo.json',
  ])
})

test('records requests and injects faults once', async () => {
  await gh.addRepo('a/b', { files: { 'README.md': 'x' } })
  gh.failNext({
    method: 'GET',
    path: /^\/repos\/a\/b$/,
    status: 403,
    headers: { 'x-ratelimit-remaining': '0' },
  })
  const first = await call('GET', '/repos/a/b')
  expect(first.status).toBe(403)
  expect(first.headers.get('x-ratelimit-remaining')).toBe('0')
  expect((await call('GET', '/repos/a/b')).status).toBe(200)
  gh.dropConnectionOn({ method: 'GET', path: /^\/repos\/a\/b$/ })
  await expect(call('GET', '/repos/a/b')).rejects.toThrow()
  expect(gh.requests.map((r) => `${r.method} ${r.path}`)).toEqual(
    Array(3).fill('GET /repos/a/b'),
  )
})
