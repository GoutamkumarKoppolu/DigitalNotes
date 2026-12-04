import { expect, test } from './fixtures'

// Exact security headers are asserted in headers.spec.ts.
test('the app loads', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Whiteboard' })).toBeVisible()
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
