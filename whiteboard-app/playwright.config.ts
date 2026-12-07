import { defineConfig, devices } from '@playwright/test'

// Wrangler serves the built site with the production _headers (CSP) and the real auth functions.
// - 8788: dist/ exactly as deployed — Chromium, Firefox, perf, and the exact-header checks.
// - 8789: dist-webkit/, identical except its CSP omits `upgrade-insecure-requests`, which WebKit
//   misapplies to http://localhost (scripts/webkit-dist.ts, DECISIONS 2026-12-04).
const MAIN = 'http://localhost:8788'
const WEBKIT = 'http://localhost:8789'

// Test-only, non-secret values so the real auth functions can run (SEC-T08). Never real keys.
const bindings = (origin: string) =>
  [
    'APP_ORIGIN=' + origin,
    'GITHUB_APP_CLIENT_ID=e2e-client',
    'GITHUB_APP_CLIENT_SECRET=e2e-not-a-secret',
    'COOKIE_ENCRYPTION_KEY=' + Buffer.alloc(32, 1).toString('base64'),
  ]
    .map((b) => '--binding ' + b)
    .join(' ')

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  // Excalidraw is heavy; more parallel browsers than this starve each other of CPU.
  workers: process.env.CI ? 2 : 3,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure' },
  // One browser at a time (Chromium → Firefox → WebKit → perf): on one machine, parallel
  // browsers starve each other (Firefox contexts hang on close; perf needs a quiet CPU).
  projects: [
    {
      name: 'chromium',
      testIgnore: /perf\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: MAIN },
    },
    {
      name: 'firefox',
      dependencies: ['chromium'],
      // CDP-only (pen/touch emulation, CPU throttling); offline: Firefox's emulated offline
      // mode fails navigations before the service worker can answer (NS_ERROR_OFFLINE).
      testIgnore: /(tablet|perf|offline)\.spec\.ts/,
      // Locally (Windows) Playwright-Firefox hangs under the full suite, so it runs the NF-04
      // cross-browser smoke set plus security/privacy; CI (Linux) runs everything on Firefox.
      testMatch: process.env.CI
        ? undefined
        : /(smoke|headers|persona-priya|persona-arjun|security|privacy)\.spec\.ts/,
      use: { ...devices['Desktop Firefox'], baseURL: MAIN },
    },
    {
      name: 'webkit',
      dependencies: ['firefox'],
      // headers: this server's CSP differs by one directive (see above).
      testIgnore: /(tablet|perf|headers)\.spec\.ts/,
      use: { ...devices['Desktop Safari'], baseURL: WEBKIT },
    },
    {
      name: 'perf',
      dependencies: ['webkit'],
      testMatch: /perf\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: MAIN },
    },
  ],
  webServer: [
    {
      command: `npm run preview -- ${bindings(MAIN)}`,
      url: MAIN,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npm run preview:webkit -- ${bindings(WEBKIT)}`,
      url: WEBKIT,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
