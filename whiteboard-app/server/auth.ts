// GitHub App login, server side (spec §10.2, config doc §8, SEC-05/06/12/15/16).
// Stores nothing, logs nothing but `endpoint status code`. Used by functions/api/auth/*.

export interface Env {
  GITHUB_APP_CLIENT_ID: string
  GITHUB_APP_CLIENT_SECRET: string
  COOKIE_ENCRYPTION_KEY: string // 32 random bytes, base64
  APP_ORIGIN: string // e.g. https://whiteboard.pages.dev
}
export type Handler = (ctx: { request: Request; env: Env }) => Promise<Response>

const GITHUB = 'https://github.com'
const API = 'https://api.github.com'
const OAUTH_TTL = 600 // seconds

// ---------- small helpers ----------

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0),
  )
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)))

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function key(env: Env) {
  const raw = Uint8Array.from(atob(env.COOKIE_ENCRYPTION_KEY), (c) =>
    c.charCodeAt(0),
  )
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}

export async function seal(env: Env, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new TextEncoder().encode(JSON.stringify(value))
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env), data),
  )
  return `${b64url(iv)}.${b64url(sealed)}`
}

export async function unseal<T>(
  env: Env,
  token: string | undefined,
): Promise<T | null> {
  if (!token) return null
  try {
    const [iv, data] = token.split('.')
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64url(iv) },
      await key(env),
      fromB64url(data),
    )
    return JSON.parse(new TextDecoder().decode(plain)) as T
  } catch {
    return null // tampered, wrong key, or garbage
  }
}

// `__Host-` needs Secure + Path=/ and no Domain. Browsers may refuse Secure cookies on
// http://localhost, so only there the prefix is dropped (config doc §8.1).
const cookieName = (env: Env, name: string) =>
  env.APP_ORIGIN.startsWith('http://localhost') ? name : `__Host-${name}`
export const OAUTH_COOKIE = 'wb_oauth'
export const RT_COOKIE = 'wb_rt'

export function readCookie(
  request: Request,
  env: Env,
  name: string,
): string | undefined {
  const want = cookieName(env, name)
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === want) return v.join('=')
  }
}

export function setCookie(
  env: Env,
  name: string,
  value: string,
  sameSite: 'Lax' | 'Strict',
  maxAge: number,
) {
  return `${cookieName(env, name)}=${value}; Path=/; HttpOnly; Secure; SameSite=${sameSite}; Max-Age=${maxAge}`
}
export const clearCookie = (
  env: Env,
  name: string,
  sameSite: 'Lax' | 'Strict',
) => setCookie(env, name, '', sameSite, 0)

/** The only log line functions ever write (SEC-16). */
export const log = (endpoint: string, status: number, code = '') =>
  console.log(`${endpoint} ${status} ${code}`.trim())

async function fetchJson(
  url: string,
  init: RequestInit,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) })
  const text = await res.text()
  let body: Record<string, unknown>
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    body = {}
  }
  return { status: res.status, body }
}

const tokenRequest = (env: Env, params: Record<string, string>) =>
  fetchJson(`${GITHUB}/login/oauth/access_token`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env.GITHUB_APP_CLIENT_ID,
      client_secret: env.GITHUB_APP_CLIENT_SECRET,
      ...params,
    }),
  })

const redirect = (location: string, cookies: string[] = []) => {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store',
  })
  cookies.forEach((c) => headers.append('Set-Cookie', c))
  return new Response(null, { status: 302, headers })
}

const json = (status: number, body: unknown, cookies: string[] = []) => {
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  })
  cookies.forEach((c) => headers.append('Set-Cookie', c))
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers,
  })
}

/** SEC-12: POST endpoints only accept same-origin JSON requests. */
const allowedPost = (request: Request, env: Env) =>
  request.headers.get('Origin') === env.APP_ORIGIN &&
  (request.headers.get('Content-Type') ?? '').split(';')[0].trim() ===
    'application/json'

// ---------- endpoints ----------

export const login: Handler = async ({ env }) => {
  const state = random(32)
  const verifier = random(32)
  const challenge = b64url(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
    ),
  )
  const sealed = await seal(env, {
    state,
    verifier,
    exp: Date.now() + OAUTH_TTL * 1000,
  })
  const url = new URL(`${GITHUB}/login/oauth/authorize`)
  url.searchParams.set('client_id', env.GITHUB_APP_CLIENT_ID)
  url.searchParams.set('redirect_uri', `${env.APP_ORIGIN}/api/auth/callback`)
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  log('login', 302)
  return redirect(url.toString(), [
    setCookie(env, OAUTH_COOKIE, sealed, 'Lax', OAUTH_TTL),
  ])
}

export const callback: Handler = async ({ request, env }) => {
  const params = new URL(request.url).searchParams
  const clear = clearCookie(env, OAUTH_COOKIE, 'Lax')
  const fail = (reason: string) => {
    log('callback', 302, reason)
    return redirect(`/?github=error&reason=${reason}`, [clear])
  }
  const saved = await unseal<{ state: string; verifier: string; exp: number }>(
    env,
    readCookie(request, env, OAUTH_COOKIE),
  )
  const state = params.get('state') ?? ''
  if (
    !saved ||
    saved.exp < Date.now() ||
    !timingSafeEqual(saved.state, state)
  ) {
    // GitHub's own return after the user picked repos for the app, when the GitHub App still has
    // "Request user authorization (OAuth) during installation" on (it then comes here, not to the
    // Setup URL). We started no login, so the code is never exchanged; the app just reopens its
    // dialog. Only a numeric id and a known action are passed on.
    const installation = params.get('installation_id') ?? ''
    const action = params.get('setup_action') ?? ''
    if (/^\d{1,20}$/.test(installation) && /^(install|update)$/.test(action)) {
      log('callback', 302, 'installation')
      return redirect(
        `/?installation_id=${installation}&setup_action=${action}`,
        [clear],
      )
    }
    return fail('state')
  }
  const code = params.get('code')
  if (!code) return fail('denied')
  let res
  try {
    res = await tokenRequest(env, {
      code,
      redirect_uri: `${env.APP_ORIGIN}/api/auth/callback`,
      code_verifier: saved.verifier,
    })
  } catch {
    return fail('network')
  }
  const refresh = res.body.refresh_token
  if (res.status !== 200 || typeof refresh !== 'string')
    return fail(typeof res.body.error === 'string' ? 'exchange' : 'config')
  const maxAge = Number(res.body.refresh_token_expires_in) || 60 * 60 * 24 * 30
  // The access token is discarded here; the app gets a fresh one from /refresh.
  log('callback', 302, 'ok')
  return redirect('/?github=connected', [
    clear,
    setCookie(env, RT_COOKIE, await seal(env, refresh), 'Strict', maxAge),
  ])
}

async function redeemRefreshToken(env: Env, refreshToken: string) {
  return tokenRequest(env, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
}

export const refresh: Handler = async ({ request, env }) => {
  if (!allowedPost(request, env)) {
    log('refresh', 403, 'origin')
    return json(403, { error: 'forbidden' })
  }
  const token = await unseal<string>(env, readCookie(request, env, RT_COOKIE))
  if (!token) {
    log('refresh', 401, 'missing')
    return json(401, { error: 'not_connected' })
  }
  let res
  try {
    res = await redeemRefreshToken(env, token)
  } catch {
    log('refresh', 502, 'network')
    return json(502, { error: 'github_unreachable' })
  }
  const access = res.body.access_token
  const rotated = res.body.refresh_token
  if (
    res.status !== 200 ||
    typeof access !== 'string' ||
    typeof rotated !== 'string'
  ) {
    log('refresh', 401, 'revoked')
    return json(401, { error: 'not_connected' }, [
      clearCookie(env, RT_COOKIE, 'Strict'),
    ])
  }
  const expiresAt = new Date(
    Date.now() + (Number(res.body.expires_in) || 28_800) * 1000,
  ).toISOString()
  const maxAge = Number(res.body.refresh_token_expires_in) || 60 * 60 * 24 * 30
  log('refresh', 200)
  return json(200, { accessToken: access, expiresAt }, [
    setCookie(env, RT_COOKIE, await seal(env, rotated), 'Strict', maxAge),
  ])
}

export const logout: Handler = async ({ request, env }) => {
  if (!allowedPost(request, env)) {
    log('logout', 403, 'origin')
    return json(403, { error: 'forbidden' })
  }
  const body = (await request.json().catch(() => ({}))) as {
    accessToken?: unknown
  }
  let accessToken =
    typeof body.accessToken === 'string' ? body.accessToken : undefined
  const stored = await unseal<string>(env, readCookie(request, env, RT_COOKIE))
  let revoked = !accessToken && !stored // nothing to revoke
  try {
    if (!accessToken && stored) {
      const res = await redeemRefreshToken(env, stored)
      if (typeof res.body.access_token === 'string')
        accessToken = res.body.access_token
    }
    // Revoke the whole authorization, so GitHub shows no active grant (config doc §9.1 step 5).
    if (accessToken) {
      const res = await fetch(
        `${API}/applications/${env.GITHUB_APP_CLIENT_ID}/grant`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Basic ${btoa(`${env.GITHUB_APP_CLIENT_ID}:${env.GITHUB_APP_CLIENT_SECRET}`)}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ access_token: accessToken }),
          signal: AbortSignal.timeout(10_000),
        },
      )
      revoked = res.ok || res.status === 404 // 404: the grant is already gone
    }
  } catch {
    revoked = false
  }
  // The cookie is cleared either way; the client tells the user if GitHub still has the grant.
  const cookie = [clearCookie(env, RT_COOKIE, 'Strict')]
  if (!revoked) {
    log('logout', 502, 'revoke_failed')
    return json(502, { error: 'revoke_failed' }, cookie)
  }
  log('logout', 204)
  return json(204, null, cookie)
}

/** Security headers on function responses too (config doc §7); no request logging (SEC-16). */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.github.com; worker-src 'self' blob:; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Frame-Options': 'DENY',
  'Cache-Control': 'no-store',
}

export async function withSecurityHeaders(
  next: () => Promise<Response>,
  endpoint: string,
): Promise<Response> {
  let res: Response
  try {
    res = await next()
  } catch {
    log(endpoint, 500, 'unhandled')
    res = json(500, { error: 'server_error' })
  }
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v)
  return out
}
