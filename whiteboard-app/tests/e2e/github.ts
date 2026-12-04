import type { BrowserContext } from '@playwright/test'
import { getResponse } from 'msw'
import { auditRequests } from '../mocks/github/allowlist'
import { createFakeGitHub } from '../mocks/github/fakeGitHub'
import { expect, test as base } from './fixtures'

// GitHub for E2E (03-TEST-SCENARIOS §8.1): the browser's calls to api.github.com and
// /api/auth/* are routed by Playwright into the in-memory fake, which runs in the test process.
// Nothing mock-related ships in the app bundle. Several browser contexts (devices) can share one
// fake, which is how the two-device scenarios work.

export const TEST_TOKEN = 'ghu_TEST_ACCESS_TOKEN_0001'

export type FakeGitHub = ReturnType<typeof createFakeGitHub> & {
  authCalls: string[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers':
    'authorization, content-type, x-github-api-version, accept',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
  'access-control-expose-headers': 'x-ratelimit-remaining, x-ratelimit-reset',
}

export async function routeGitHub(context: BrowserContext, fake: FakeGitHub) {
  await context.route('https://api.github.com/**', async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers: CORS })
    const raw = ['GET', 'HEAD'].includes(req.method())
      ? null
      : req.postDataBuffer()
    const body = raw ? new Uint8Array(raw) : undefined
    const res = await getResponse(
      fake.handlers,
      new Request(req.url(), {
        method: req.method(),
        headers: req.headers(),
        body,
      }),
    )
    if (!res || res.type === 'error') return route.abort('failed')
    await route.fulfill({
      status: res.status,
      headers: { ...Object.fromEntries(res.headers), ...CORS },
      body: Buffer.from(await res.arrayBuffer()),
    })
  })
  // The real functions are unit-tested (AUTH-01…08); here they stand in for a completed login.
  await context.route('**/api/auth/login', (route) => {
    fake.authCalls.push('login')
    // A page that moves on to the callback result (WebKit cannot fulfil 302s in Playwright).
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<meta http-equiv="refresh" content="0;url=/?github=connected">',
    })
  })
  await context.route('**/api/auth/refresh', (route) => {
    fake.authCalls.push('refresh')
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'cache-control': 'no-store' },
      body: JSON.stringify({
        accessToken: TEST_TOKEN,
        expiresAt: new Date(Date.now() + 8 * 3600_000).toISOString(),
      }),
    })
  })
  await context.route('**/api/auth/logout', (route) => {
    fake.authCalls.push(`logout ${route.request().postData() ?? ''}`)
    return route.fulfill({ status: 204 })
  })
}

/** Tree-entry workspace slugs seen in pushes, for the GH-16 path check. */
const slugsIn = (fake: FakeGitHub) =>
  [
    ...new Set(
      fake.requests
        .filter((r) => r.method === 'POST' && r.path.endsWith('/git/trees'))
        .flatMap((r) =>
          (r.body as { tree: { path: string }[] }).tree.map(
            (e) => e.path.split('/')[1],
          ),
        )
        .filter(Boolean),
    ),
  ] as string[]

export const test = base.extend<{ github: FakeGitHub; branch: string }>({
  // Playwright cannot route requests from service-worker-controlled pages in WebKit/Firefox,
  // and the fake lives in those routes. Offline (service worker) behaviour has its own spec.
  serviceWorkers: 'block',
  branch: ['main', { option: true }],
  github: async ({ context, branch }, use) => {
    const fake: FakeGitHub = Object.assign(createFakeGitHub(), {
      authCalls: [] as string[],
    })
    await routeGitHub(context, fake)
    await use(fake)
    // GH-16 / SEC-T02: every GitHub call in the test matched the allowlist.
    expect(
      auditRequests(fake.requests, { branch, workspaceSlugs: slugsIn(fake) }),
      'GitHub API allowlist',
    ).toEqual([])
  },
})

export { expect }

export const MARKER = JSON.stringify({
  app: 'whiteboard-app',
  formatVersion: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
})
