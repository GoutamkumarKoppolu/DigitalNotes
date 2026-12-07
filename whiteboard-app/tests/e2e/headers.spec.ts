import { expect, test } from './fixtures'

// SEC-T08: every HTML and API response carries the headers from config doc §7, values exact.

const EXPECTED: Record<string, string> = {
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.github.com; worker-src 'self' blob:; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-frame-options': 'DENY',
}

const expectHeaders = (headers: Record<string, string>) => {
  for (const [name, value] of Object.entries(EXPECTED))
    expect(headers[name], name).toBe(value)
}

test('SEC-T08 HTML responses', async ({ request }) => {
  const res = await request.get('/', { ignoreHTTPSErrors: true })
  expect(res.status()).toBe(200)
  expectHeaders(res.headers())
})

test('SEC-T08 / SEC-T11 API responses from the real auth functions', async ({
  request,
  baseURL,
}) => {
  const login = await request.get('/api/auth/login', {
    maxRedirects: 0,
    ignoreHTTPSErrors: true,
  })
  expect(login.status()).toBe(302)
  expectHeaders(login.headers())
  expect(login.headers()['cache-control']).toBe('no-store')
  expect(login.headers().location).toMatch(
    /^https:\/\/github\.com\/login\/oauth\/authorize\?/,
  )

  // CSRF protection: refresh without our Origin and JSON content type is refused.
  const refused = await request.post('/api/auth/refresh', {
    headers: { Origin: 'https://evil.example' },
    data: '{}',
    ignoreHTTPSErrors: true,
  })
  expect(refused.status()).toBe(403)
  expectHeaders(refused.headers())
  const notConnected = await request.post('/api/auth/refresh', {
    headers: {
      Origin: new URL(baseURL ?? '').origin,
      'Content-Type': 'application/json',
    },
    data: '{}',
    ignoreHTTPSErrors: true,
  })
  expect(notConnected.status()).toBe(401)
})
