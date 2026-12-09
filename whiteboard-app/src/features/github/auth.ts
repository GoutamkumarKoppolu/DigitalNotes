import { z } from 'zod'
import { useApp } from '../../app/store'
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
async function setConnected(value: boolean) {
  await db.settings.put({ key: CONNECTED, value })
  useApp.setState({ githubConnected: value }) // the top bar's GitHub buttons follow this
}

/** What to tell the user for each failure reason /api/auth/callback reports (server/auth.ts). */
const AUTH_ERRORS: Record<string, string> = {
  state:
    "GitHub didn't connect: the sign-in took too long or was started in another tab. Click Connect GitHub again.",
  denied:
    "GitHub didn't connect: the request was cancelled on GitHub. Click Connect GitHub to try again.",
  network:
    "GitHub didn't connect: GitHub couldn't be reached. Check your connection and try again.",
  exchange:
    "GitHub didn't connect: GitHub refused the sign-in. Click Connect GitHub to try again.",
  config:
    "GitHub didn't connect: this site's GitHub settings are incomplete. If you run this site, check its GitHub App ID and secret.",
}
export const authErrorMessage = (reason: string | null) =>
  AUTH_ERRORS[reason ?? ''] ??
  "GitHub didn't connect. Nothing changed; you can try again."

/** Handle the redirect back from /api/auth/callback, then clean the URL. */
export async function handleAuthRedirect(): Promise<
  'connected' | { error: string } | null
> {
  const url = new URL(location.href)
  const result = url.searchParams.get('github')
  if (!result) return null
  const reason = url.searchParams.get('reason')
  url.searchParams.delete('github')
  url.searchParams.delete('reason')
  history.replaceState(null, '', url.pathname + url.search + url.hash)
  if (result === 'connected') {
    await setConnected(true)
    return 'connected'
  }
  return { error: authErrorMessage(reason) }
}

export const connect = () => location.assign('/api/auth/login')

const APP_SLUG = import.meta.env.VITE_GITHUB_APP_SLUG as string | undefined
export const INSTALL_URL = APP_SLUG
  ? `https://github.com/apps/${APP_SLUG}/installations/new`
  : 'https://github.com/settings/installations'

/**
 * Go to GitHub's repo-access page in this tab. With the GitHub App's "Redirect on update" on,
 * GitHub sends the user back to the setup URL (the app) when they save, and the dialog reopens.
 * `known` are the repos already listed, so the one just added can be picked out on return.
 */
export async function manageRepoAccess(
  returnTo: 'sync' | 'open',
  known?: string[],
) {
  await db.settings.put({ key: 'githubPending', value: returnTo })
  if (known) await db.settings.put({ key: 'reposBefore', value: known })
  else await db.settings.delete('reposBefore')
  location.assign(INSTALL_URL)
}

/**
 * Back from GitHub's repo-access page? Clean the URL. GitHub's installation_id is never used:
 * anyone can forge it, and the repo list is always read fresh from the API.
 */
export function handleAccessRedirect(): boolean {
  const url = new URL(location.href)
  if (!url.searchParams.has('installation_id')) return false
  url.searchParams.delete('installation_id')
  url.searchParams.delete('setup_action')
  history.replaceState(null, '', url.pathname + url.search + url.hash)
  return true
}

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
