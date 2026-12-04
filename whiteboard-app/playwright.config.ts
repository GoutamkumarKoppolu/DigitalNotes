import { defineConfig, devices } from '@playwright/test'

// Two Wrangler servers serve the same dist/ with the production _headers (CSP):
// - HTTP for Chromium/Firefox: service workers (offline, P1-06) need a trusted origin, and a
//   self-signed certificate is not one.
// - HTTPS for WebKit: it applies `upgrade-insecure-requests` even on localhost, so plain HTTP
//   breaks the page there. Offline is therefore covered on Chromium and Firefox only.
const HTTP = 'http://localhost:8788'
const HTTPS = 'https://localhost:8789'

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  // Excalidraw is heavy; more parallel browsers than this starve each other of CPU.
  workers: process.env.CI ? 2 : 4,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure' },
  // One browser at a time (Chromium → Firefox → WebKit → perf). On a single machine, parallel
  // browsers starve each other: Wrangler's local HTTPS server stalls chunk downloads, Firefox
  // contexts hang on close, and the perf budget needs a quiet CPU.
  projects: [
    {
      name: 'chromium',
      testIgnore: /perf\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: HTTP },
    },
    {
      name: 'firefox',
      dependencies: ['chromium'],
      // CDP-only (pen/touch emulation, CPU throttling); offline: Firefox's emulated offline
      // mode fails navigations before the service worker can answer (NS_ERROR_OFFLINE).
      testIgnore: /(tablet|perf|offline)\.spec\.ts/,
      use: { ...devices['Desktop Firefox'], baseURL: HTTP },
    },
    {
      name: 'webkit',
      dependencies: ['firefox'],
      testIgnore: /(offline|tablet|perf)\.spec\.ts/,
      use: {
        ...devices['Desktop Safari'],
        baseURL: HTTPS,
        ignoreHTTPSErrors: true, // Wrangler's self-signed local certificate
      },
    },
    {
      name: 'perf',
      dependencies: ['webkit'],
      testMatch: /perf\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: HTTP },
    },
  ],
  webServer: [
    {
      command: 'npm run preview',
      url: HTTP,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'npm run preview:https',
      url: HTTPS,
      ignoreHTTPSErrors: true,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
