import exifr from 'exifr'
import { expect, test } from './fixtures'
import {
  createWorkspace,
  drawShape,
  dropFile,
  GEN,
  pageRecord,
  pasteFile,
  sceneElements,
  waitForCanvas,
  waitForSave,
} from './helpers'

// P1 — Priya, final-year student preparing for placements (03-TEST-SCENARIOS §3).

test('P1-01 first visit, no account', async ({ page }) => {
  await page.addInitScript(() => {
    if (
      typeof StorageManager === 'undefined' ||
      !StorageManager.prototype.persist
    )
      return
    const original = StorageManager.prototype.persist
    StorageManager.prototype.persist = function () {
      localStorage.setItem('persistRequested', 'yes')
      return original.call(this)
    }
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'InkVault' })).toBeVisible()
  await expect(page.getByText(/sign in|log in/i)).toHaveCount(0)
  await page.getByLabel('Name your workspace').fill('Placement Prep')
  await page.getByRole('button', { name: 'Create' }).click()
  await waitForCanvas(page)
  await expect(page.getByRole('tab', { name: 'Untitled' })).toBeVisible()
  await expect(page.getByLabel('Workspace', { exact: true })).toHaveValue(/.+/)
  const { supported, requested } = await page.evaluate(() => ({
    supported: typeof navigator.storage?.persist === 'function',
    requested: localStorage.getItem('persistRequested'),
  }))
  if (supported) expect(requested).toBe('yes')
})

test('P1-02 organise pages', async ({ page }) => {
  await createWorkspace(page, 'Placement Prep')
  for (const title of ['Arrays', 'Binary Search', 'OS Scheduling']) {
    const count = await page.locator('.page-list li').count()
    await page.getByRole('button', { name: 'Add page' }).click()
    await expect(page.locator('.page-list li')).toHaveCount(count + 1)
    await page
      .getByRole('navigation')
      .getByRole('button', { name: 'Untitled' })
      .last()
      .waitFor()
    const last = page.locator('.page-list li').last()
    await last.getByLabel(/Actions for/).click()
    await last.getByRole('button', { name: 'Rename' }).click()
    await page.getByLabel('Page name').fill(title)
    await page.getByLabel('Page name').press('Enter')
    await expect(page.locator('.page-list')).toContainText(title)
  }
  const first = page.locator('.page-list li').first()
  await first.getByLabel(/Actions for/).click()
  await first.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('Page name').fill('Index')
  await page.getByLabel('Page name').press('Enter')

  await page
    .getByTestId('page-item-Binary Search')
    .dragTo(page.getByTestId('page-item-Arrays'))
  await expect(page.locator('.page-list .page-open')).toHaveText([
    'Index',
    'Binary Search',
    'Arrays',
    'OS Scheduling',
  ])

  const os = page.getByTestId('page-item-OS Scheduling')
  await os.getByLabel(/Actions for/).click()
  await os.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('.page-list .page-open')).toHaveText([
    'Index',
    'Binary Search',
    'Arrays',
    'OS Scheduling',
  ])
  await os.getByLabel(/Actions for/).click()
  await os.getByRole('button', { name: 'Delete' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete page' })
    .click()

  const expected = ['Index', 'Binary Search', 'Arrays']
  await expect(page.locator('.page-list .page-open')).toHaveText(expected)
  await page.reload()
  await expect(page.locator('.page-list .page-open')).toHaveText(expected)
})

test('P1-03 paste lecture screenshots (EXIF stripped, deduplicated)', async ({
  page,
}) => {
  const original = await exifr.gps(`${GEN}/lecture-slide-gps.jpg`)
  expect(original?.latitude).toBeGreaterThan(12) // the fixture really carries GPS

  await createWorkspace(page, 'Placement Prep')
  await pasteFile(page, `${GEN}/lecture-slide-gps.jpg`, 'image/jpeg')
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.type === 'image').length,
    )
    .toBe(1)
  await pasteFile(page, `${GEN}/lecture-slide-gps.jpg`, 'image/jpeg')
  await dropFile(page, '.canvas', `${GEN}/diagram.png`, 'image/png')
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.type === 'image').length,
    )
    .toBe(3)
  await waitForSave(page)

  const stored = await page.evaluate(async () =>
    (await window.__wb.db.assets.toArray()).map((a) => ({
      hash: a.hash,
      mimeType: a.mimeType,
      bytes: Array.from(a.bytes),
    })),
  )
  expect(stored).toHaveLength(2) // the second paste reused the first asset
  // WebP where the browser can encode it, otherwise PNG; either way re-encoded and metadata-free.
  for (const asset of stored) {
    expect(['image/webp', 'image/png']).toContain(asset.mimeType)
    expect(
      await exifr.parse(Buffer.from(asset.bytes)).catch(() => undefined),
    ).toBeFalsy()
  }
  const record = await pageRecord(page, 'Untitled')

  for (const asset of stored)
    expect(record?.canvas.files[asset.hash]?.asset).toBe(
      `assets/${asset.hash}.${asset.mimeType === 'image/webp' ? 'webp' : 'png'}`,
    )
})

test('P1-04 Markdown notes with checklist and code; sticky note', async ({
  page,
}) => {
  await createWorkspace(page, 'Placement Prep')
  const notes = [
    '# Heaps',
    '',
    '- [ ] revise heaps',
    '',
    '| Op | Cost |',
    '|---|---|',
    '| push | log n |',
    '',
    '```python',
    'def push(h, x):',
    '    return h',
    '```',
    '',
  ].join('\n')
  await page.getByLabel('Notes (Markdown)').fill(notes)
  await page.getByRole('tab', { name: 'Preview' }).click()
  const preview = page.locator('.notes-preview')
  await expect(preview.getByRole('heading', { name: 'Heaps' })).toBeVisible()
  await expect(preview.locator('table')).toContainText('log n')
  await expect(preview.locator('pre code .hljs-keyword').first()).toHaveText(
    'def',
  )
  await preview.getByRole('checkbox').click()
  await page.getByRole('tab', { name: 'Write' }).click()
  await expect(page.getByLabel('Notes (Markdown)')).toHaveValue(
    /- \[x\] revise heaps/,
  )

  // Sticky notes live in the command palette (human decision 2026-12-07: no top-bar button).
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox', { name: 'Type a command' }).fill('sticky')
  await page.keyboard.press('Enter')
  // "Saved locally" is already showing from the notes edit: wait for the note itself first.
  await expect
    .poll(async () =>
      (await sceneElements(page)).some((e) => e.type === 'rectangle'),
    )
    .toBe(true)
  await waitForSave(page)
  await page.reload()
  await waitForCanvas(page)
  const elements = await sceneElements(page)
  expect(elements.some((e) => e.type === 'rectangle')).toBe(true)
  expect(elements.some((e) => e.type === 'text' && e.text === 'Note')).toBe(
    true,
  )
  await expect(page.locator('.notes-preview')).toContainText('revise heaps')
})

test('P1-05 crash safety: work survives a hard reload', async ({ page }) => {
  await createWorkspace(page, 'Placement Prep')
  await drawShape(page, 'r', 120, 120)
  await drawShape(page, 'o', 320, 120)
  await drawShape(page, 'd', 520, 120)
  await page.getByLabel('Notes (Markdown)').fill('Kadane: max subarray in O(n)')
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await page.waitForTimeout(1200)
  await page.reload()
  await waitForCanvas(page)
  await expect
    .poll(async () => (await sceneElements(page)).map((e) => e.type).sort())
    .toEqual(['diamond', 'ellipse', 'rectangle'])
  await expect(page.locator('.notes-preview')).toContainText('Kadane')
})
