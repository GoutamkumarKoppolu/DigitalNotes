import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useApp } from '../../src/app/store'
import {
  connect,
  disconnect,
  getToken,
  authErrorMessage,
  handleAccessRedirect,
  handleAuthRedirect,
  INSTALL_URL,
  isConnected,
  manageRepoAccess,
} from '../../src/features/github/auth'
import { workspaceReadme } from '../../src/features/github/readme'
import { db } from '../../src/storage/db'

const TOKEN = 'ghu_TEST_ACCESS_TOKEN_0001'
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(async () => {
  await db.delete()
  await db.open()
  fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  history.replaceState(null, '', '/')
})
afterEach(async () => {
  await disconnect() // reset the module's in-memory token between tests
  vi.unstubAllGlobals()
})

const ok = (expiresInMs = 8 * 3600_000) =>
  new Response(
    JSON.stringify({
      accessToken: TOKEN,
      expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
    }),
    { status: 200 },
  )

test('EC-09: a user who never connected makes no request at all', async () => {
  expect(await getToken()).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('the redirect back from GitHub is recorded and removed from the URL', async () => {
  history.replaceState(null, '', '/?github=connected&x=1#h')
  expect(await handleAuthRedirect()).toBe('connected')
  expect(location.search).toBe('?x=1')
  expect(location.hash).toBe('#h')
  expect(await isConnected()).toBe(true)

  history.replaceState(null, '', '/?github=error&reason=state')
  expect(await handleAuthRedirect()).toEqual({
    error: expect.stringContaining('took too long') as string,
  })
  expect(location.search).toBe('')
  expect(await handleAuthRedirect()).toBeNull()
})

test("back from GitHub's repo-access page: the URL is cleaned and the forgeable installation_id is not kept", async () => {
  history.replaceState(null, '', '/?installation_id=42&setup_action=update#h')
  expect(handleAccessRedirect()).toBe(true)
  expect(location.search).toBe('')
  expect(location.hash).toBe('#h')
  expect(await db.settings.toArray()).toEqual([]) // nothing stored, still not connected
  expect(await isConnected()).toBe(false)
  expect(handleAccessRedirect()).toBe(false)
})

test('each sign-in failure gets its own explanation', () => {
  expect(authErrorMessage('denied')).toContain('cancelled on GitHub')
  expect(authErrorMessage('network')).toContain("couldn't be reached")
  expect(authErrorMessage('exchange')).toContain('refused')
  expect(authErrorMessage('config')).toContain('settings are incomplete')
  expect(authErrorMessage('something-new')).toBe(
    "GitHub didn't connect. Nothing changed; you can try again.",
  )
  expect(authErrorMessage(null)).toContain('try again')
})

test('GH-01: token fetched once, kept in memory only, refreshed when forced or near expiry', async () => {
  history.replaceState(null, '', '/?github=connected')
  await handleAuthRedirect()
  fetchMock.mockResolvedValueOnce(ok())
  expect(await getToken()).toBe(TOKEN)
  expect(await getToken()).toBe(TOKEN)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  expect(url).toBe('/api/auth/refresh')
  expect(init.method).toBe('POST')
  expect((init.headers as Record<string, string>)['Content-Type']).toBe(
    'application/json',
  )

  fetchMock.mockResolvedValueOnce(ok(30_000)) // expires within a minute → refreshed next time
  expect(await getToken(true)).toBe(TOKEN)
  fetchMock.mockResolvedValueOnce(ok())
  await getToken()
  expect(fetchMock).toHaveBeenCalledTimes(3)

  // SEC-06: no token anywhere the page could persist it.
  const stored = JSON.stringify(await db.settings.toArray())
  expect(stored).not.toContain(TOKEN)
  expect(JSON.stringify({ ...localStorage })).not.toContain(TOKEN)
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(TOKEN)
  expect(document.cookie).not.toContain(TOKEN)
})

test('a 401 from refresh means disconnected; other failures are plain-language errors', async () => {
  history.replaceState(null, '', '/?github=connected')
  await handleAuthRedirect()
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 502 }))
  await expect(getToken()).rejects.toThrow(/not available right now/)
  fetchMock.mockRejectedValueOnce(new TypeError('offline'))
  await expect(getToken()).rejects.toThrow(/Check your connection/)
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }))
  expect(await getToken()).toBeNull()
  expect(await isConnected()).toBe(false)
})

test('GH-13 / SEC-15: disconnect posts the in-memory token to logout and forgets everything', async () => {
  history.replaceState(null, '', '/?github=connected')
  await handleAuthRedirect()
  fetchMock.mockResolvedValueOnce(ok())
  await getToken()
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
  await disconnect()
  const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit]
  expect(url).toBe('/api/auth/logout')
  expect(JSON.parse(String(init.body))).toEqual({ accessToken: TOKEN })
  expect(await isConnected()).toBe(false)
  expect(await getToken()).toBeNull()
  // Offline logout still clears local state, and reports that GitHub wasn't told.
  fetchMock.mockRejectedValueOnce(new TypeError('offline'))
  await expect(disconnect()).resolves.toBe(false)
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 502 }))
  await expect(disconnect()).resolves.toBe(false)
})

test("the top bar's connected flag follows connect, an expired sign-in and disconnect", async () => {
  const connected = () => useApp.getState().githubConnected
  history.replaceState(null, '', '/?github=connected')
  await handleAuthRedirect()
  expect(connected()).toBe(true)
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }))
  await getToken()
  expect(connected()).toBe(false)
  history.replaceState(null, '', '/?github=connected')
  await handleAuthRedirect()
  await disconnect()
  expect(connected()).toBe(false)
})

test('concurrent callers share one refresh (refresh tokens rotate)', async () => {
  history.replaceState(null, '', '/?github=connected')
  await handleAuthRedirect()
  fetchMock.mockResolvedValueOnce(ok())
  const tokens = await Promise.all([getToken(), getToken(true), getToken()])
  expect(tokens).toEqual([TOKEN, TOKEN, TOKEN])
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('connect navigates to the login endpoint', () => {
  const assign = vi.fn()
  vi.stubGlobal('location', { ...location, assign })
  connect()
  expect(assign).toHaveBeenCalledWith('/api/auth/login')
})

test('giving repo access leaves for GitHub in this tab and remembers where to come back to', async () => {
  const assign = vi.fn()
  vi.stubGlobal('location', { ...location, assign })
  await manageRepoAccess('sync', ['meera/courses'])
  expect(assign).toHaveBeenCalledWith(INSTALL_URL)
  expect(await db.settings.get('githubPending')).toMatchObject({
    value: 'sync',
  })
  expect(await db.settings.get('reposBefore')).toMatchObject({
    value: ['meera/courses'],
  })
  await manageRepoAccess('open') // no list on screen: nothing stale is left to compare with
  expect(await db.settings.get('githubPending')).toMatchObject({
    value: 'open',
  })
  expect(await db.settings.get('reposBefore')).toBeUndefined()
})

test('workspace README links previews when present and escapes Markdown in names', () => {
  const ws = {
    id: 'w',
    name: 'Notes *v2*',
    slug: 'notes',
    createdAt: '',
    updatedAt: '',
    pageOrder: [],
  }
  const page = { id: 'p', title: 'A [b]', slug: 'a-b' } as never
  const md = workspaceReadme(
    ws,
    [page],
    new Set(['p']),
    'https://inkvault.example/?repo=o%2Fr&workspace=notes',
  )
  expect(md).toContain(
    '**[Open in InkVault](<https://inkvault.example/?repo=o%2Fr&workspace=notes>)**',
  )
  expect(md).toContain('# Notes \\*v2\\*')
  expect(md).toContain('![A \\[b\\]](pages/a-b/preview.svg)')
})
