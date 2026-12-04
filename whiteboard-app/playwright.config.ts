import { defineConfig, devices } from '@playwright/test'

// HTTPS like production: WebKit applies upgrade-insecure-requests even on localhost.
export const BASE_URL = 'https://localhost:8788'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true, // Wrangler's self-signed local certificate
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  // Serves dist/ through Wrangler so _headers (CSP) apply exactly as in production.
  webServer: {
    command: 'npm run preview',
    url: BASE_URL,
    ignoreHTTPSErrors: true,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
