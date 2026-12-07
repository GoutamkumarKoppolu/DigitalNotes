import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  createWorkspace,
  sceneElements,
  waitForCanvas,
  waitForSave,
} from './helpers'

// P3 — Meera, course learner on a laptop and a tablet with stylus (03-TEST-SCENARIOS §5).

const githubCalls = (page: Page) => {
  const calls: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('api.github.com') || r.url().includes('/api/auth/'))
      calls.push(r.url())
  })
  return calls
}

async function newWorkspace(page: Page, name: string) {
  await page.getByRole('button', { name: 'New workspace' }).click()
  await page.getByLabel('Name your workspace').fill(name)
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
  await expect(
    page.getByLabel('Workspace', { exact: true }).locator('option:checked'),
  ).toHaveText(name)
  await waitForCanvas(page)
}

async function addPage(page: Page, title: string) {
  const count = await page.locator('.page-list li').count()
  await page.getByRole('button', { name: '+ Add page' }).click()
  await expect(page.locator('.page-list li')).toHaveCount(count + 1)
  const last = page.locator('.page-list li').last()
  await last.getByLabel(/Actions for/).click()
  await last.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('Page name').fill(title)
  await page.getByLabel('Page name').press('Enter')
  await expect(page.locator('.page-list')).toContainText(title)
}

const pageTitles = (page: Page) =>
  page.locator('.page-list .page-open').allTextContents()

test('P3-01 several courses, kept apart', async ({ page }) => {
  const calls = githubCalls(page)
  await createWorkspace(page, 'ML Course')
  await addPage(page, 'Gradient Descent')
  await newWorkspace(page, 'Cloud Course')
  await addPage(page, 'IAM Basics')
  await newWorkspace(page, 'Scratch')

  const select = page.getByLabel('Workspace', { exact: true })
  await select.selectOption({ label: 'ML Course' })
  await expect
    .poll(() => pageTitles(page))
    .toEqual(['Untitled', 'Gradient Descent'])
  await select.selectOption({ label: 'Cloud Course' })
  await expect.poll(() => pageTitles(page)).toEqual(['Untitled', 'IAM Basics'])

  await page
    .getByRole('button', { name: 'Rename workspace Cloud Course' })
    .click()
  await page.getByLabel('Workspace name').fill('Cloud Practitioner')
  await page.getByLabel('Workspace name').press('Enter')
  await expect(select.locator('option:checked')).toHaveText(
    'Cloud Practitioner',
  )
  await expect.poll(() => pageTitles(page)).toEqual(['Untitled', 'IAM Basics'])

  await select.selectOption({ label: 'Scratch' })
  await page.getByRole('button', { name: 'Delete workspace Scratch' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete workspace' })
    .click()
  await expect(select.locator('option')).toHaveText([
    'Cloud Practitioner',
    'ML Course',
  ])
  expect(calls).toEqual([])
})

test('P3-02 bring boards in and out (byte-identical zip round trip)', async ({
  page,
}, testInfo) => {
  await createWorkspace(page, 'ML Course')
  await page
    .getByLabel('Choose files to import')
    .setInputFiles('tests/fixtures/external/sample.excalidraw')
  await expect(
    page
      .getByRole('tablist', { name: 'Open pages' })
      .getByRole('tab', { name: 'sample' }),
  ).toBeVisible()
  await waitForCanvas(page)
  await expect
    .poll(async () =>
      (await sceneElements(page)).map(({ type, x, y, text }) => ({
        type,
        x,
        y,
        text,
      })),
    )
    .toEqual([
      { type: 'rectangle', x: 0, y: 0, text: undefined },
      { type: 'text', x: 20, y: 30, text: 'Gradient descent' },
      { type: 'ellipse', x: 300, y: 0, text: undefined },
    ])
  await page.getByLabel('Notes (Markdown)').fill('Learning rate matters')
  await waitForSave(page)

  await page.locator('summary', { hasText: 'Export' }).click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Workspace as .zip' }).click(),
  ])
  const zipPath = testInfo.outputPath('ml-course.zip')
  await file.saveAs(zipPath)
  const exported = unzipSync(readFileSync(zipPath))

  await page.getByRole('button', { name: 'Delete workspace ML Course' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete workspace' })
    .click()
  await expect(page.getByRole('heading', { name: 'Whiteboard' })).toBeVisible()
  await page.getByLabel('Choose a workspace zip').setInputFiles(zipPath)
  await waitForCanvas(page)

  const again = await page.evaluate(async () => {
    const [ws] = await window.__wb.db.workspaces.toArray()
    return Array.from((await window.__wb.workspaceZip(ws.id)).bytes)
  })
  const reimported = unzipSync(Uint8Array.from(again))
  expect(Object.keys(reimported).sort()).toEqual(Object.keys(exported).sort())
  for (const path of Object.keys(exported))
    expect(
      Buffer.from(reimported[path]).equals(Buffer.from(exported[path])),
      path,
    ).toBe(true)
})
