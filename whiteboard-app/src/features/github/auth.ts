import { z } from 'zod'
import { db } from '../../storage/db'

// SEC-06: the access token lives in this module's memory only — never in localStorage,
// sessionStorage, IndexedDB, URLs or logs. The refresh token is an HttpOnly cookie the page
// cannot read. The only thing stored locally is a non-secret "has connected" flag, so a user
// who never connects makes zero requests to /api/auth (spec §3 principle 8).

const CONNECTED = 'githubConnected'
let token: { value: string; expiresAt: number } | null = null

const refreshResponse = z.object({
  accessToken: z.string().min(1),
  expiresAt: z.iso.datetime(),
})

export class AuthUnavailableError extends Error {}

export const isConnected = async () =>
  (await db.settings.get(CONNECTED))?.value === true
const setConnected = (value: boolean) =>
  db.settings.put({ key: CONNECTED, value })

/** Handle the redirect back from /api/auth/callback, then clean the URL. */
export async function handleAuthRedirect(): Promise<
  'connected' | 'error' | null
> {
  const url = new URL(location.href)
  const result = url.searchParams.get('github')
  if (!result) return null
  url.searchParams.delete('github')
  url.searchParams.delete('reason')
  history.replaceState(null, '', url.pathname + url.search + url.hash)
  if (result === 'connected') {
    await setConnected(true)
    return 'connected'
  }
  return 'error'
}

export const connect = () => location.assign('/api/auth/login')

// Refresh tokens rotate: two refreshes at once would spend the same one, and the loser would
// sign the user out. Concurrent callers share one refresh.
let refreshing: Promise<string | null> | null = null

/** A valid access token, refreshing it when needed; null when not connected. */
export async function getToken(force = false): Promise<string | null> {
  if (!force && token && token.expiresAt - 60_000 > Date.now())
    return token.value
  refreshing ??= refresh().finally(() => (refreshing = null))
  return refreshing
}

async function refresh(): Promise<string | null> {
  if (!(await isConnected())) return null
  let res: Response
  try {
    res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new AuthUnavailableError(
      "Couldn't reach the sign-in service. Check your connection and try again.",
    )
  }
  if (res.status === 401) {
    token = null
    await setConnected(false)
    return null
  }
  if (!res.ok)
    throw new AuthUnavailableError(
      'GitHub sign-in is not available right now. Try again in a moment.',
    )
  const body = refreshResponse.parse(await res.json())
  token = { value: body.accessToken, expiresAt: Date.parse(body.expiresAt) }
  return token.value
}

/**
 * SEC-15: revoke with GitHub (server side), clear the cookie and the in-memory token.
 * Resolves false when GitHub could not confirm the revoke (offline, GitHub down).
 */
export async function disconnect(): Promise<boolean> {
  const accessToken = token?.value
  token = null
  await setConnected(false)
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(accessToken ? { accessToken } : {}),
    credentials: 'same-origin',
  }).catch(() => null) // local state is already cleared
  return res?.ok === true
}
