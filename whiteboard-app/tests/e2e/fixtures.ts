import { test as base, expect } from '@playwright/test'
import { isAllowedUrl } from './network'

type Guards = {
  /** Console errors matching one of these are expected by the test (e.g. a deliberate CSP block). */
  allowConsoleErrors: RegExp[]
  guards: undefined
}

// Every E2E test gets the network audit, dialog guard and console guard (03-TEST-SCENARIOS §8.5).
export const test = base.extend<Guards>({
  allowConsoleErrors: [[], { option: true }],
  guards: [
    async ({ context, page, baseURL, allowConsoleErrors }, use) => {
      if (!baseURL)
        throw new Error('baseURL must be set in playwright.config.ts')
      const ownOrigin = new URL(baseURL).origin
      const blockedRequests: string[] = []
      const dialogs: string[] = []
      const consoleErrors: string[] = []
      // Chrome reports Excalidraw's `unload` listener as a policy violation; harmless, not ours.
      const allowed = [
        ...allowConsoleErrors,
        /Permissions policy violation: unload/,
        // Firefox: a reload aborting a download in flight (e.g. the OCR worker fetching its data).
        // Font loads report the same abort by number (0x804B0002).
        /NS_BINDING_ABORTED|status=2152398850 /,
      ]

      await context.route('**/*', (route) => {
        const url = route.request().url()
        // Automated tests never reach real GitHub or our auth functions; specs that need them
        // use the `github` fixture (tests/e2e/github.ts), whose routes take precedence.
        const unmocked =
          url.startsWith('https://api.github.com/') ||
          new URL(url).pathname.startsWith('/api/auth/')
        if (!unmocked && isAllowedUrl(url, ownOrigin)) return route.continue()
        // A user opening a github.com link in a new tab is a navigation, not an app request.
        if (
          route.request().isNavigationRequest() &&
          new URL(url).origin === 'https://github.com'
        )
          return route.abort('aborted')
        blockedRequests.push(unmocked ? `unmocked: ${url}` : url)
        return route.abort('blockedbyclient')
      })
      page.on('dialog', (d) => {
        dialogs.push(`${d.type()}: ${d.message()}`)
        void d.dismiss()
      })
      page.on('console', (m) => {
        // GitHub answers some normal questions with 404/409/422 (e.g. an empty repo); browsers
        // log those as errors. They are expected API outcomes, not app failures.
        const githubStatus =
          m.text().startsWith('Failed to load resource') &&
          m.location().url.startsWith('https://api.github.com/')
        if (
          m.type() === 'error' &&
          !githubStatus &&
          !allowed.some((r) => r.test(m.text()))
        )
          consoleErrors.push(m.text())
      })
      page.on('pageerror', (e) => {
        if (!allowed.some((r) => r.test(e.message)))
          consoleErrors.push(e.message)
      })

      await use(undefined)

      expect(blockedRequests, 'requests to non-allowed hosts').toEqual([])
      expect(dialogs, 'unexpected dialogs').toEqual([])
      expect(consoleErrors, 'console errors').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
