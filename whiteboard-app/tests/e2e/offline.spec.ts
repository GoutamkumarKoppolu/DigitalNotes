import { expect, test } from './fixtures'
import {
  createWorkspace,
  drawShape,
  GEN,
  pageRecord,
  pasteFile,
  sceneElements,
  waitForCanvas,
  waitForSave,
} from './helpers'

// P1-06 — Priya studies on poor Wi-Fi (F-PR-04). Chromium only; see playwright.config.ts.

// Offline, a font that was never used online has no cached copy; the service worker answers
// with a network error and the browser falls back to a system font. WebKit logs that.
test.use({
  allowConsoleErrors: [
    /Response served by service worker is an error|Cannot load \./,
  ],
})

test('P1-06 offline study after one visit', async ({ page, context }) => {
  await createWorkspace(page, 'Placement Prep')
  // Let the service worker install and take control, then load the editor once more so the
  // lazily loaded canvas chunks are in its cache.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await waitForCanvas(page)
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true)

  await context.setOffline(true)
  await page.reload()
  await waitForCanvas(page)

  await page.getByRole('button', { name: '+ Add page' }).click()
  await expect(
    page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab'),
  ).toHaveCount(2)
  await drawShape(page, 'r', 150, 150)
  await pasteFile(page, `${GEN}/diagram.png`, 'image/png')
  await page.getByLabel('Notes (Markdown)').fill('Revise paging while offline')
  await expect
    .poll(async () => (await sceneElements(page)).map((e) => e.type).sort())
    .toEqual(['image', 'rectangle'])
  await waitForSave(page)

  await context.setOffline(false)
  await page.reload()
  await waitForCanvas(page)
  const second = await page.evaluate(
    async () => (await window.__wb.db.pages.toArray()).length,
  )
  expect(second).toBe(2)
  const record = await pageRecord(page, 'Untitled')
  expect(record).not.toBeNull()
  const notes = await page.evaluate(async () =>
    (await window.__wb.db.pages.toArray()).map((p) => p.notesMarkdown),
  )
  expect(notes).toContain('Revise paging while offline')
})
