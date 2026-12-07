// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  callback,
  login,
  logout,
  refresh,
  seal,
  type Env,
} from '../../../server/auth'

// AUTH-01…AUTH-08 (03-TEST-SCENARIOS §6), fetch mocked: GitHub is never called for real.

const ORIGIN = 'https://wb.example.pages.dev'
const env: Env = {
  GITHUB_APP_CLIENT_ID: 'Iv23liTESTCLIENT',
  GITHUB_APP_CLIENT_SECRET: 'TEST_SECRET_DO_NOT_SHIP',
  COOKIE_ENCRYPTION_KEY: btoa(
    String.fromCharCode(...new Uint8Array(32).fill(7)),
  ),
  APP_ORIGIN: ORIGIN,
}
const ACCESS = 'ghu_TEST_ACCESS_TOKEN_0001'
const REFRESH = 'ghr_TEST_REFRESH_TOKEN_0001'
const ROTATED = 'ghr_TEST_REFRESH_TOKEN_0002'

let fetchMock: ReturnType<typeof vi.fn>
const logs: string[] = []

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const)
    vi.spyOn(console, level).mockImplementation(
      (...args: unknown[]) => void logs.push(args.map(String).join(' ')),
    )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const github = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
const cookiesOf = (res: Response) => res.headers.getSetCookie()
const cookieValue = (res: Response, name: string) =>
  cookiesOf(res)
    .find((c) => c.startsWith(`__Host-${name}=`))
    ?.split(';')[0]
    .split('=')
    .slice(1)
    .join('=')
const post = (
  path: string,
  headers: Record<string, string>,
  cookie = '',
  body = '{}',
) =>
  new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { ...headers, Cookie: cookie },
    body,
  })
const goodHeaders = { Origin: ORIGIN, 'Content-Type': 'application/json' }

test('AUTH-01 login redirects to GitHub with exact redirect_uri, random state, PKCE and a Lax cookie', async () => {
  const a = await login({
    request: new Request(`${ORIGIN}/api/auth/login`),
    env,
  })
  const b = await login({
    request: new Request(`${ORIGIN}/api/auth/login`),
    env,
  })
  expect(a.status).toBe(302)
  const url = new URL(a.headers.get('Location') ?? '')
  expect(url.origin + url.pathname).toBe(
    'https://github.com/login/oauth/authorize',
  )
  expect(url.searchParams.get('client_id')).toBe(env.GITHUB_APP_CLIENT_ID)
  expect(url.searchParams.get('redirect_uri')).toBe(
    `${ORIGIN}/api/auth/callback`,
  )
  expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(url.searchParams.get('state')?.length).toBeGreaterThanOrEqual(43)
  expect(url.searchParams.get('state')).not.toBe(
    new URL(b.headers.get('Location') ?? '').searchParams.get('state'),
  )
  const cookie = cookiesOf(a).find((c) => c.startsWith('__Host-wb_oauth='))
  expect(cookie).toMatch(/HttpOnly/)
  expect(cookie).toMatch(/Secure/)
  expect(cookie).toMatch(/SameSite=Lax/)
  expect(cookie).toMatch(/Path=\//)
  expect(fetchMock).not.toHaveBeenCalled()
})

async function startLogin() {
  const res = await login({
    request: new Request(`${ORIGIN}/api/auth/login`),
    env,
  })
  const state =
    new URL(res.headers.get('Location') ?? '').searchParams.get('state') ?? ''
  return { state, cookie: `__Host-wb_oauth=${cookieValue(res, 'wb_oauth')}` }
}
const callbackReq = (query: string, cookie: string) =>
  new Request(`${ORIGIN}/api/auth/callback?${query}`, {
    headers: { Cookie: cookie },
  })

test('AUTH-02 callback with a wrong or missing state never exchanges the code', async () => {
  const { cookie } = await startLogin()
  for (const req of [
    callbackReq('code=abc&state=wrong', cookie),
    callbackReq('code=abc&state=x', ''),
  ]) {
    const res = await callback({ request: req, env })
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('/?github=error&reason=state')
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test("GitHub's return after choosing repos goes back to the app without exchanging the code", async () => {
  const res = await callback({
    request: callbackReq('code=abc&installation_id=42&setup_action=update', ''),
    env,
  })
  expect(res.status).toBe(302)
  expect(res.headers.get('Location')).toBe(
    '/?installation_id=42&setup_action=update',
  )
  expect(fetchMock).not.toHaveBeenCalled() // no login was started, so no token is fetched
  for (const q of [
    'code=abc&installation_id=42&setup_action=delete',
    'code=abc&installation_id=4x2&setup_action=update',
    'code=abc&installation_id=42',
  ]) {
    const bad = await callback({ request: callbackReq(q, ''), env })
    expect(bad.headers.get('Location')).toBe('/?github=error&reason=state')
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test('AUTH-03 callback success: one exchange, encrypted Strict refresh cookie, no token in the response', async () => {
  const { state, cookie } = await startLogin()
  fetchMock.mockResolvedValueOnce(
    github(200, {
      access_token: ACCESS,
      refresh_token: REFRESH,
      refresh_token_expires_in: 15_897_600,
    }),
  )
  const res = await callback({
    request: callbackReq(`code=abc&state=${state}`, cookie),
    env,
  })
  expect(fetchMock).toHaveBeenCalledOnce()
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  expect(url).toBe('https://github.com/login/oauth/access_token')
  expect(JSON.parse(String(init.body))).toMatchObject({
    code: 'abc',
    redirect_uri: `${ORIGIN}/api/auth/callback`,
  })
  expect(JSON.parse(String(init.body)).code_verifier).toMatch(
    /^[A-Za-z0-9_-]{43}$/,
  )
  expect(res.headers.get('Location')).toBe('/?github=connected')
  const rt = cookiesOf(res).find((c) => c.startsWith('__Host-wb_rt='))
  expect(rt).toMatch(/HttpOnly/)
  expect(rt).toMatch(/Secure/)
  expect(rt).toMatch(/SameSite=Strict/)
  expect(rt).not.toContain(REFRESH)
  const everything = [...res.headers.entries()].flat().join(' ')
  expect(everything).not.toContain(ACCESS)
  expect(everything).not.toContain(REFRESH)
})

test('AUTH-04 refresh rejects a bad Origin or non-JSON content type without calling GitHub', async () => {
  const rt = `__Host-wb_rt=${await seal(env, REFRESH)}`
  const badHeaders: Record<string, string>[] = [
    { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    { 'Content-Type': 'application/json' },
    { Origin: ORIGIN, 'Content-Type': 'text/plain' },
    { Origin: ORIGIN, 'Content-Type': 'application/x-www-form-urlencoded' },
  ]
  for (const headers of badHeaders) {
    const res = await refresh({
      request: post('/api/auth/refresh', headers, rt),
      env,
    })
    expect(res.status).toBe(403)
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test('AUTH-05 refresh returns a short-lived token, rotates the cookie, and is never cached', async () => {
  const rt = `__Host-wb_rt=${await seal(env, REFRESH)}`
  fetchMock.mockResolvedValueOnce(
    github(200, {
      access_token: ACCESS,
      expires_in: 28_800,
      refresh_token: ROTATED,
      refresh_token_expires_in: 15_897_600,
    }),
  )
  const res = await refresh({
    request: post('/api/auth/refresh', goodHeaders, rt),
    env,
  })
  expect(res.status).toBe(200)
  expect(res.headers.get('Cache-Control')).toBe('no-store')
  const body = (await res.json()) as { accessToken: string; expiresAt: string }
  expect(body.accessToken).toBe(ACCESS)
  expect(Date.parse(body.expiresAt)).toBeGreaterThan(Date.now() + 7 * 3600_000)
  expect(
    JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body)),
  ).toMatchObject({
    grant_type: 'refresh_token',
    refresh_token: REFRESH,
  })
  const next = cookieValue(res, 'wb_rt')
  expect(next).toBeTruthy()
  expect(next).not.toBe(rt.split('=')[1])
  expect(next).not.toContain(ROTATED)
})

test('AUTH-06 refresh with a revoked token clears the cookie and returns 401', async () => {
  const rt = `__Host-wb_rt=${await seal(env, REFRESH)}`
  fetchMock.mockResolvedValueOnce(github(200, { error: 'bad_refresh_token' }))
  const res = await refresh({
    request: post('/api/auth/refresh', goodHeaders, rt),
    env,
  })
  expect(res.status).toBe(401)
  expect(cookiesOf(res).find((c) => c.startsWith('__Host-wb_rt='))).toMatch(
    /Max-Age=0/,
  )

  const missing = await refresh({
    request: post('/api/auth/refresh', goodHeaders, ''),
    env,
  })
  expect(missing.status).toBe(401)
  const tampered = await refresh({
    request: post('/api/auth/refresh', goodHeaders, '__Host-wb_rt=abc.def'),
    env,
  })
  expect(tampered.status).toBe(401)
})

test('AUTH-07 logout revokes the grant with GitHub and clears the cookie', async () => {
  const rt = `__Host-wb_rt=${await seal(env, REFRESH)}`
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
  const res = await logout({
    request: post(
      '/api/auth/logout',
      goodHeaders,
      rt,
      JSON.stringify({ accessToken: ACCESS }),
    ),
    env,
  })
  expect(res.status).toBe(204)
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  expect(url).toBe(
    `https://api.github.com/applications/${env.GITHUB_APP_CLIENT_ID}/grant`,
  )
  expect(init.method).toBe('DELETE')
  expect(JSON.parse(String(init.body))).toEqual({ access_token: ACCESS })
  expect(cookiesOf(res).find((c) => c.startsWith('__Host-wb_rt='))).toMatch(
    /Max-Age=0/,
  )

  // Without an access token in memory, logout trades the refresh token for one first.
  fetchMock.mockResolvedValueOnce(
    github(200, { access_token: ACCESS, refresh_token: ROTATED }),
  )
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
  await logout({ request: post('/api/auth/logout', goodHeaders, rt), env })
  expect(fetchMock).toHaveBeenCalledTimes(3)

  // GitHub refuses or can't be reached: the cookie is still cleared, and the client is told.
  for (const failure of [
    () => fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 })),
    () => fetchMock.mockRejectedValueOnce(new Error('network')),
  ]) {
    failure()
    const failed = await logout({
      request: post(
        '/api/auth/logout',
        goodHeaders,
        rt,
        JSON.stringify({ accessToken: ACCESS }),
      ),
      env,
    })
    expect(failed.status).toBe(502)
    expect(
      cookiesOf(failed).find((c) => c.startsWith('__Host-wb_rt=')),
    ).toMatch(/Max-Age=0/)
  }

  const forbidden = await logout({
    request: post(
      '/api/auth/logout',
      { 'Content-Type': 'application/json' },
      rt,
    ),
    env,
  })
  expect(forbidden.status).toBe(403)
})

test('AUTH-08 nothing secret was ever logged across AUTH-01…07', () => {
  const all = logs.join('\n')
  for (const secret of [
    ACCESS,
    REFRESH,
    ROTATED,
    env.GITHUB_APP_CLIENT_SECRET,
    'code=abc',
    env.COOKIE_ENCRYPTION_KEY,
  ])
    expect(all).not.toContain(secret)
  expect(all).not.toMatch(/wb_rt=|wb_oauth=/)
})
