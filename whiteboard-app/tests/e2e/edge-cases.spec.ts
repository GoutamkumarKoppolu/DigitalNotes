import { readFileSync } from 'node:fs'
import { expect, test } from './fixtures'
import {
  createWorkspace,
  drawShape,
  pageRecord,
  sceneElements,
  waitForCanvas,
  waitForSave,
} from './helpers'

// EC-01…EC-03 (03-TEST-SCENARIOS §9).

test('EC-01 unusual names get valid, unique slugs; display names are kept', async ({
  page,
}) => {
  const names = [
    'हिंदी नोट्स',
    '🚀 Launch 🚀',
    'L'.repeat(200),
    '     ',
    'Duplicate',
    'Duplicate',
  ]
  await createWorkspace(page, names[0])
  for (const name of names.slice(1)) {
    await page.getByRole('button', { name: 'New workspace' }).click()
    await page.getByLabel('Name your workspace').fill(name)
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Create' })
      .click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await expect(
    page.getByLabel('Workspace', { exact: true }).locator('option'),
  ).toHaveCount(names.length)
  const stored = await page.evaluate(async () =>
    (await window.__wb.db.workspaces.toArray()).map(({ name, slug }) => ({
      name,
      slug,
    })),
  )
  for (const { slug } of stored) {
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    expect(slug.length).toBeLessThanOrEqual(60)
  }
  expect(new Set(stored.map((s) => s.slug)).size).toBe(stored.length)
  const byName = (n: string) =>
    stored.filter((s) => s.name === n).map((s) => s.slug)
  expect(byName('हिंदी नोट्स')[0]).toMatch(/^workspace-[a-z0-9]{8}$/)
  expect(byName('🚀 Launch 🚀')).toEqual(['launch'])
  expect(byName('L'.repeat(200))).toEqual(['l'.repeat(60)])
  expect(byName('Duplicate').sort()).toEqual(['duplicate', 'duplicate-2'])
  expect(byName('Untitled workspace')[0]).toMatch(/^workspace-[a-z0-9]{8}$/) // only spaces
})

test('EC-02 the same workspace in two tabs: second is read-only until it takes over', async ({
  page,
  context,
}) => {
  await createWorkspace(page, 'Placement Prep')
  const second = await context.newPage()
  await second.goto('/')
  await waitForCanvas(second)
  await expect(second.getByRole('alert')).toContainText('open in another tab')
  await expect(second.getByRole('button', { name: 'Add page' })).toBeDisabled()
  await expect(second.getByLabel('Notes (Markdown)')).toHaveAttribute(
    'readonly',
    '',
  )

  await second.getByRole('button', { name: 'Edit here instead' }).click()
  await expect(second.getByRole('alert')).toHaveCount(0)
  await expect(second.getByRole('button', { name: 'Add page' })).toBeEnabled()
  await expect(page.getByRole('alert')).toContainText('open in another tab')
  await expect(page.getByRole('button', { name: 'Add page' })).toBeDisabled()
})

test('EC-03 after browser data is cleared, the welcome screen offers Open from GitHub', async ({
  page,
  browser,
}) => {
  await createWorkspace(page, 'Placement Prep')
  // Cleared browser data = a profile with no storage: a fresh context.
  const cleared = await browser.newContext({ ignoreHTTPSErrors: true })
  const fresh = await cleared.newPage()
  await fresh.goto(page.url())
  await expect(fresh.getByRole('heading', { name: 'InkVault' })).toBeVisible()
  await expect(
    fresh.getByRole('button', { name: 'Open from GitHub' }),
  ).toBeVisible()
  await cleared.close()
})

test('NF-05 storage full: clear message, a download that keeps the unsaved work, no data loss', async ({
  page,
}, testInfo) => {
  await createWorkspace(page, 'Full Disk')
  await page.evaluate(() => {
    const pages = window.__wb.db.pages as unknown as Record<string, unknown>
    pages.realUpdate = pages.update
    pages.update = () =>
      Promise.reject(new DOMException('Quota exceeded', 'QuotaExceededError'))
  })
  await drawShape(page, 'r', 150, 150)
  await page.getByLabel('Notes (Markdown)').fill('remember this')
  await expect(page.locator('.save-state')).toHaveText('Not saved')
  const banner = page.getByRole('alert').filter({ hasText: 'storage' })
  await expect(banner).toBeVisible()
  await expect(
    banner.getByRole('button', { name: 'Export workspace (.zip)' }),
  ).toBeVisible()
  await expect(
    banner.getByRole('button', { name: 'Save to GitHub' }),
  ).toBeVisible()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    banner.getByRole('button', { name: 'Download this page' }).click(),
  ])
  const path = testInfo.outputPath(file.suggestedFilename())
  await file.saveAs(path)
  const saved = JSON.parse(readFileSync(path, 'utf8')) as {
    elements: { type: string }[]
  }
  expect(saved.elements.map((e) => e.type)).toEqual(['rectangle'])

  // Space is freed: the next change saves everything that was waiting.
  await page.evaluate(() => {
    const pages = window.__wb.db.pages as unknown as Record<string, unknown>
    pages.update = pages.realUpdate
  })
  await drawShape(page, 'o', 400, 150)
  await page.getByLabel('Notes (Markdown)').fill('remember this too')
  await waitForSave(page)
  await expect(banner).toHaveCount(0)
  const record = await pageRecord(page, 'Untitled')
  expect(
    (record?.canvas.elements as { type: string }[]).map((e) => e.type).sort(),
  ).toEqual(['ellipse', 'rectangle'])
  expect(record?.notesMarkdown).toBe('remember this too')
  expect((await sceneElements(page)).length).toBe(2)
})

test('EC-10 a long workspace name keeps every sidebar control inside the sidebar', async ({
  page,
}) => {
  await createWorkspace(page, 'Claude exam preparation and revision notes 2026')
  const sidebar = page.locator('.sidebar')
  const right = (box: { x: number; width: number } | null) =>
    box ? box.x + box.width : Infinity
  const edge = right(await sidebar.boundingBox())
  for (const name of [
    'Open from GitHub',
    'New workspace',
    /^Rename workspace/,
    /^Delete workspace/,
  ]) {
    const button = sidebar.getByRole('button', { name })
    expect(right(await button.boundingBox())).toBeLessThanOrEqual(edge)
  }
  expect(
    await page
      .locator('.sidebar')
      .evaluate((s) => s.scrollWidth <= s.clientWidth),
  ).toBe(true)
})
