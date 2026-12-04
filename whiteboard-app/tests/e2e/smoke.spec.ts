import { expect, test } from './fixtures'

const EXPECTED_HEADERS: Record<string, string> = {
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.github.com; worker-src 'self' blob:; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
}

test('empty app loads with the security headers', async ({ page }) => {
  const response = await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Whiteboard' })).toBeVisible()
  const headers = response?.headers() ?? {}
  for (const [name, value] of Object.entries(EXPECTED_HEADERS))
    expect(headers[name]).toBe(value)
})

test.describe('CSP blocks foreign hosts', () => {
  test.use({
    allowConsoleErrors: [
      /evil\.example|Content Security Policy|Refused to connect|CSP/i,
    ],
  })

  test('fetch to a non-allowed host is refused by the browser', async ({
    page,
  }) => {
    await page.goto('/')
    const outcome = await page.evaluate(() =>
      fetch('https://evil.example/track').then(
        () => 'loaded',
        () => 'blocked',
      ),
    )
    expect(outcome).toBe('blocked')
  })
})
