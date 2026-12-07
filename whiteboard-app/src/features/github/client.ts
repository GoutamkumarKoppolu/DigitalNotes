// Minimal GitHub REST client: only api.github.com (SEC-10), the user's token, plain-language
// errors with a next step (spec §17). Responses are validated by the callers with zod.

export const API = 'https://api.github.com'

export type GitHubErrorKind =
  'auth' | 'rate' | 'notFound' | 'conflict' | 'forbidden' | 'network' | 'other'

export class GitHubError extends Error {
  kind: GitHubErrorKind
  status?: number
  constructor(kind: GitHubErrorKind, message: string, status?: number) {
    super(message)
    this.kind = kind
    this.status = status
  }
}

export type GetToken = (force?: boolean) => Promise<string | null>

export interface GitHub {
  request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    path: string,
    body?: unknown,
  ): Promise<T>
}

export function createGitHub(getToken: GetToken): GitHub {
  async function request<T>(
    method: string,
    path: string,
    body: unknown,
    retried: boolean,
  ): Promise<T> {
    const token = await getToken(retried)
    if (!token) throw new GitHubError('auth', 'Connect GitHub to continue.')
    let res: Response
    try {
      res = await fetch(API + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      })
    } catch {
      throw new GitHubError(
        'network',
        "Couldn't reach GitHub. Check your connection and try again.",
      )
    }
    // GH-09: one automatic refresh on an expired token, then give up cleanly.
    if (res.status === 401 && !retried)
      return request<T>(method, path, body, true)
    if (res.status === 401)
      throw new GitHubError(
        'auth',
        'Your GitHub session ended. Reconnect GitHub.',
        401,
      )
    if (
      res.status === 429 ||
      (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')
    ) {
      const reset = Number(res.headers.get('x-ratelimit-reset'))
      const when = reset
        ? new Date(reset * 1000).toLocaleTimeString()
        : 'a few minutes'
      throw new GitHubError(
        'rate',
        `GitHub's rate limit was reached. Try again after ${when}.`,
        res.status,
      )
    }
    if (res.status === 404)
      throw new GitHubError('notFound', 'Not found on GitHub.', 404)
    if (res.status === 409 || res.status === 422)
      throw new GitHubError(
        'conflict',
        'GitHub rejected the change.',
        res.status,
      )
    if (res.status === 403)
      throw new GitHubError(
        'forbidden',
        'This app does not have access to that on GitHub.',
        403,
      )
    if (!res.ok)
      throw new GitHubError(
        'other',
        `GitHub returned an error (${res.status}). Try again.`,
        res.status,
      )
    return (res.status === 204 ? undefined : await res.json()) as T
  }
  return { request: (method, path, body) => request(method, path, body, false) }
}
