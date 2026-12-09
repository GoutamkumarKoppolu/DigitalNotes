import { expect, test } from './fixtures'
import {
  createWorkspace,
  drawShape,
  GEN,
  pasteFile,
  sceneElements,
  waitForCanvas,
  waitForSave,
} from './helpers'

// EC-09 — GitHub is optional (spec §3 principle 8). Someone who never connects GitHub can do
// everything, is never nagged, and the app never calls GitHub or our auth endpoints.

test('EC-09 full use without ever connecting GitHub', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000)
  const githubCalls: string[] = []
  page.on('request', (r) => {
    const url = r.url()
    if (url.includes('api.github.com') || url.includes('/api/auth/'))
      githubCalls.push(url)
  })

  await createWorkspace(page, 'Placement Prep')
  await expect(page.locator('.hint')).toHaveCount(1)
  await page.getByRole('button', { name: 'Add page' }).click()
  await expect(
    page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab'),
  ).toHaveCount(2)
  await waitForCanvas(page)
  await drawShape(page, 'r', 150, 150)
  await pasteFile(page, `${GEN}/diagram.png`, 'image/png')
  await page.getByLabel('Notes (Markdown)').fill('All local')
  await expect.poll(async () => (await sceneElements(page)).length).toBe(2)
  await waitForSave(page)

  await page.locator('summary', { hasText: 'Export' }).click()
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Page as PNG' }).click(),
  ])
  await page.locator('summary', { hasText: 'Export' }).click()
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Workspace as .zip' }).click(),
  ])
  const zipPath = testInfo.outputPath('placement-prep.zip')
  await zip.saveAs(zipPath)

  await page.getByRole('button', { name: 'New workspace' }).click()
  await page.getByLabel('Name your workspace').fill('Second')
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
  await waitForCanvas(page)
  await page.getByLabel('Choose files to import').setInputFiles(zipPath)
  await expect(
    page.getByLabel('Workspace', { exact: true }).locator('option'),
  ).toHaveCount(3)
  await page.reload()
  await waitForCanvas(page)

  // Never nagged: the only GitHub UI is the neutral Connect button, no badge, no prompt.
  const button = page
    .locator('.topbar')
    .getByRole('button', { name: 'Connect GitHub', exact: true })
  await expect(button).toHaveText('Connect GitHub')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.locator('.notice', { hasText: /github|connect/i }),
  ).toHaveCount(0)
  await expect(page.locator('.hint')).toHaveCount(1) // one per workspace, in the sidebar

  // Dismissed hints stay dismissed.
  await page.locator('.hint').getByRole('button', { name: 'Dismiss' }).click()
  // Let the dismissal reach IndexedDB before reloading (a reload aborts in-flight writes).
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await window.__wb.db.settings.toArray()).some((s) =>
          s.key.startsWith('hintDismissed:'),
        ),
      ),
    )
    .toBe(true)
  await page.reload()
  await waitForCanvas(page)
  await expect(page.locator('.hint')).toHaveCount(0)

  expect(githubCalls).toEqual([])
})

test('Privacy page (spec §12) from the welcome screen and the More menu', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Privacy' }).click()
  const dialog = page.getByRole('dialog', { name: 'Privacy' })
  for (const text of [
    'no database',
    'stores nothing and logs nothing',
    'you select',
    'No analytics. No tracking.',
  ])
    await expect(dialog).toContainText(text)
  await expect(dialog.getByRole('link')).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\//,
  )
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)

  await createWorkspace(page, 'Notes')
  await page.locator('summary', { hasText: 'More' }).click()
  await page.getByRole('button', { name: 'Privacy' }).click()
  await expect(dialog).toContainText('no user accounts')
})
