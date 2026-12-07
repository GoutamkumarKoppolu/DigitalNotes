import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  createWorkspace,
  GEN,
  pasteFile,
  sceneElements,
  waitForCanvas,
} from './helpers'

// Phase 3 scenarios (03-TEST-SCENARIOS §3–5, §9): P1-08…P1-10, P2-04, P2-05, P2-07, P3-08, EC-08.

const more = async (page: Page, item: string) => {
  await page.locator('summary', { hasText: 'More' }).click()
  await page.getByRole('button', { name: item }).click()
}
const ocrDone = (page: Page, title: string) =>
  expect
    .poll(
      () =>
        page.evaluate(
          async (t) =>
            Object.values(
              (await window.__wb.db.pages.toArray()).find((p) => p.title === t)
                ?.ocr ?? {},
            ).join(' '),
          title,
        ),
      { timeout: 120_000 },
    )
    .toMatch(/\S/)

test('P1-08 find old notes, including text inside screenshots', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await createWorkspace(page, 'Placement Prep')
  await page.evaluate(async () => {
    const [ws] = await window.__wb.db.workspaces.toArray()
    for (let i = 1; i <= 13; i++)
      await window.__wb.repo.addPage(ws.id, `Topic ${i}`)
    const notes = await window.__wb.repo.addPage(ws.id, 'Searching')
    await window.__wb.repo.savePage(notes.id, {
      notesMarkdown: 'Use the binary search template for sorted arrays.',
    })
  })
  await page.reload()
  await waitForCanvas(page)
  await pasteFile(page, `${GEN}/ocr-binary-search.png`, 'image/png') // on "Untitled"
  await ocrDone(page, 'Untitled')

  await page.keyboard.press('ControlOrMeta+Shift+F')
  const dialog = page.getByRole('dialog', { name: 'Search all pages' })
  await dialog
    .getByRole('searchbox', { name: 'Search all pages' })
    .fill('binary search')
  const results = dialog.getByRole('list', { name: 'Search results' })
  await expect(
    results
      .getByRole('button')
      .filter({ hasText: 'Searching' })
      .filter({ hasText: 'notes' }),
  ).toHaveCount(1)
  const fromImage = results
    .getByRole('button')
    .filter({ hasText: 'image text' })
  await expect(fromImage).toHaveCount(1)
  await expect(fromImage).toContainText('Untitled')
  await dialog.getByRole('button', { name: 'Close' }).click()

  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Searching', exact: true })
    .click()
  await waitForCanvas(page)
  await page.keyboard.press('ControlOrMeta+Shift+F')
  await dialog.getByRole('searchbox').fill('binary search')
  await dialog.getByRole('button').filter({ hasText: 'image text' }).click()
  await expect(
    page
      .getByRole('tablist', { name: 'Open pages' })
      .getByRole('tab', { selected: true }),
  ).toHaveText('Untitled')
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Object.keys(
            window.__wb.getCanvasApi()?.getAppState().selectedElementIds ?? {},
          ).length,
      ),
    )
    .toBe(1)
})

test('P1-09 redact before sharing: pixels changed, original deleted', async ({
  page,
}) => {
  await createWorkspace(page, 'Placement Prep')
  await pasteFile(page, `${GEN}/screenshot-with-phone.png`, 'image/png')
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.type === 'image').length,
    )
    .toBe(1)
  const before = await page.evaluate(() => {
    const api = window.__wb.getCanvasApi()
    const img = api?.getSceneElements().find((e) => e.type === 'image')
    if (!api || !img || !('fileId' in img)) throw new Error('no image')
    api.updateScene({ appState: { selectedElementIds: { [img.id]: true } } })
    const s = api.getAppState()
    const toScreen = (x: number, y: number) => ({
      x: (x + s.scrollX) * s.zoom.value + s.offsetLeft,
      y: (y + s.scrollY) * s.zoom.value + s.offsetTop,
    })
    // The phone number is in the lower half of the image.
    return {
      hash: img.fileId as string,
      a: toScreen(img.x + 10, img.y + img.height * 0.55),
      b: toScreen(img.x + img.width - 10, img.y + img.height - 5),
    }
  })

  await more(page, 'Redact selected image')
  await expect(page.getByRole('toolbar', { name: 'Redaction' })).toContainText(
    'permanent',
  )
  await page.mouse.move(before.a.x, before.a.y)
  await page.mouse.down()
  await page.mouse.move(before.b.x, before.b.y, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Apply redaction' }).click()
  await expect(page.getByRole('toolbar', { name: 'Redaction' })).toHaveCount(0)

  const after = await page.evaluate(async (oldHash) => {
    const img = window.__wb
      .getCanvasApi()
      ?.getSceneElements()
      .find((e) => e.type === 'image')
    const hashes = (await window.__wb.db.assets.toArray()).map((a) => a.hash)
    const asset = await window.__wb.db.assets.get(
      (img as { fileId: string }).fileId,
    )
    if (!asset) throw new Error('no asset')
    const bitmap = await createImageBitmap(
      new Blob([asset.bytes as BlobPart], { type: asset.mimeType }),
    )
    const c = document.createElement('canvas') // OffscreenCanvas is missing in WebKit
    c.width = bitmap.width
    c.height = bitmap.height
    const g = c.getContext('2d')
    if (!g) throw new Error('no ctx')
    g.drawImage(bitmap, 0, 0)
    const lower = g.getImageData(
      60,
      Math.floor(bitmap.height * 0.7),
      bitmap.width - 120,
      10,
    ).data
    let sum = 0
    for (let i = 0; i < lower.length; i += 4)
      sum += lower[i] + lower[i + 1] + lower[i + 2]
    return {
      newHash: (img as { fileId: string }).fileId,
      hashes,
      oldStored: hashes.includes(oldHash),
      avg: sum / (lower.length / 4) / 3,
    }
  }, before.hash)
  expect(after.newHash).not.toBe(before.hash)
  expect(after.oldStored).toBe(false) // the original is gone from storage
  expect(after.avg).toBeLessThan(30) // the region is now (near) black
})

test('P1-10 templates and tags', async ({ page }) => {
  await createWorkspace(page, 'Placement Prep')
  await page.getByRole('button', { name: '+ From template…' }).click()
  await page
    .getByRole('dialog', { name: 'New page from template' })
    .getByRole('button', { name: 'Cornell notes' })
    .click()
  await expect(
    page
      .getByRole('tablist', { name: 'Open pages' })
      .getByRole('tab', { selected: true }),
  ).toHaveText('Cornell notes')
  await expect
    .poll(async () =>
      (await sceneElements(page)).map((e) => e.text).filter(Boolean),
    )
    .toEqual(expect.arrayContaining(['Cues / questions', 'Notes', 'Summary']))

  const tag = async (title: string, value: string) => {
    const item = page.getByTestId(`page-item-${title}`)
    await item.getByLabel(/Actions for/).click()
    await item.getByRole('button', { name: 'Tags…' }).click()
    await page.getByLabel('Tags, separated by commas').fill(value)
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  }
  await tag('Cornell notes', 'os')
  await tag('Untitled', 'dsa')
  await page
    .getByRole('group', { name: 'Filter pages by tag' })
    .getByRole('button', { name: '#os' })
    .click()
  await expect(page.locator('.page-list li:visible .page-open')).toHaveText([
    'Cornell notes',
  ])
  const stored = await page.evaluate(async () =>
    (await window.__wb.db.pages.toArray()).map((p) => [p.title, p.tags]),
  )
  expect(stored).toEqual(
    expect.arrayContaining([
      ['Cornell notes', ['os']],
      ['Untitled', ['dsa']],
    ]),
  )
})

test('P2-04 Mermaid to an editable diagram; invalid input inserts nothing', async ({
  page,
}) => {
  await createWorkspace(page, 'Payments Platform Design')
  await more(page, 'Insert Mermaid diagram')
  const dialog = page.locator('.ttd-dialog')
  await expect(dialog).toBeVisible()
  const input = dialog.locator('textarea')
  await input.fill(readFileSync('tests/fixtures/mermaid/flowchart.mmd', 'utf8'))
  // The preview renders once Mermaid has loaded; Insert before that inserts nothing.
  await expect(dialog.locator('canvas').first()).toBeVisible({
    timeout: 30_000,
  })
  await dialog.getByRole('button', { name: /insert/i }).click()
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.type === 'arrow').length,
    )
    .toBeGreaterThanOrEqual(4)
  const labels = (await sceneElements(page)).map((e) => e.text).filter(Boolean)
  expect(labels).toEqual(
    expect.arrayContaining(['Start', 'Process payment', 'Reject']),
  )
  expect((await sceneElements(page)).some((e) => e.type === 'image')).toBe(
    false,
  ) // shapes, not a picture

  const count = (await sceneElements(page)).length
  await more(page, 'Insert Mermaid diagram')
  await input.fill(readFileSync('tests/fixtures/mermaid/invalid.mmd', 'utf8'))
  await expect(
    dialog.locator('.ttd-dialog-output-error, [class*="error"]').first(),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  expect((await sceneElements(page)).length).toBe(count)
})

test('P2-05 auto-layout tidies a messy diagram, keeps connectors, and undo restores it', async ({
  page,
}) => {
  await createWorkspace(page, 'Payments Platform Design')
  await page.evaluate(() => {
    const api = window.__wb.getCanvasApi()
    if (!api) throw new Error('no canvas')
    const nodes = Array.from({ length: 12 }, (_, i) => ({
      id: `n${i}`,
      type: 'rectangle' as const,
      x: (i * 41) % 120,
      y: (i * 29) % 90,
      width: 140,
      height: 60,
      backgroundColor: '#a5d8ff',
      fillStyle: 'solid' as const,
      label: { text: `Node ${i}` },
    }))
    const arrows = nodes.slice(1).map((n, i) => ({
      type: 'arrow' as const,
      x: 0,
      y: 0,
      start: { id: `n${Math.floor(i / 2)}` },
      end: { id: n.id },
    }))
    window.__wb.addSkeletons(api, [...nodes, ...arrows] as never)
    api.scrollToContent(undefined, { fitToViewport: true })
  })
  const boxes = async () =>
    (await sceneElements(page)).filter((e) => e.type === 'rectangle')
  const original = (await boxes()).map(({ x, y }) => [x, y])
  await page
    .locator('.excalidraw .interactive')
    .click({ position: { x: 600, y: 300 } })
  await page.keyboard.press('ControlOrMeta+a')
  await more(page, 'Auto-layout: top-down')
  await expect
    .poll(async () => (await boxes()).map(({ x, y }) => [x, y]))
    .not.toEqual(original)

  const laid = await boxes()
  for (let i = 0; i < laid.length; i++)
    for (let j = i + 1; j < laid.length; j++) {
      const [a, b] = [laid[i], laid[j]]
      expect(
        a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height,
        `${a.id} overlaps ${b.id}`,
      ).toBe(false)
    }
  const arrows = (await sceneElements(page)).filter((e) => e.type === 'arrow')
  expect(arrows.every((a) => a.startBinding && a.endBinding)).toBe(true)

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect
    .poll(async () => (await boxes()).map(({ x, y }) => [x, y]))
    .toEqual(original)
})

test('P2-07 system design toolkit: template, command palette and shape library', async ({
  page,
}) => {
  await createWorkspace(page, 'Payments Platform Design')
  await page.getByRole('button', { name: '+ From template…' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'System design' })
    .click()
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.text === 'Load balancer')
          .length,
    )
    .toBe(1)

  for (const [query, label] of [
    ['load bal', 'Load balancer'],
    ['cache', 'Cache'],
    ['queue', 'Queue'],
    ['database (sql)', 'SQL DB'],
  ]) {
    const before = (await sceneElements(page)).filter(
      (e) => e.text === label,
    ).length
    await page.keyboard.press('ControlOrMeta+k')
    const palette = page.getByRole('dialog', { name: 'Commands' })
    await palette.getByRole('combobox', { name: 'Type a command' }).fill(query)
    await expect(palette.getByRole('option').first()).toContainText('Insert')
    await page.keyboard.press('Enter')
    await expect
      .poll(
        async () =>
          (await sceneElements(page)).filter((e) => e.text === label).length,
      )
      .toBe(before + 1)
  }
  // Library shapes arrive grouped, so they move as one.
  const inserted = (await sceneElements(page)).filter(
    (e) => e.groupIds.length > 0,
  )
  expect(inserted.length).toBeGreaterThan(3)
})

test('P3-08 hand-outs: PDF of all pages in order, and a .excalidraw file', async ({
  page,
}, testInfo) => {
  await createWorkspace(page, 'Cloud Course')
  await page.evaluate(() => {
    const api = window.__wb.getCanvasApi()
    if (!api) throw new Error('no canvas')
    window.__wb.addSkeletons(api, [
      {
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 200,
        height: 100,
        label: { text: 'IAM' },
      },
    ] as never)
  })
  await page.getByRole('button', { name: '+ From template…' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Flowchart' })
    .click()
  await expect
    .poll(async () => (await sceneElements(page)).length)
    .toBeGreaterThan(5)
  await page.waitForTimeout(800) // autosave

  const download = async (item: string) => {
    await page.locator('summary', { hasText: 'Export' }).click()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: item }).click(),
    ])
    const path = testInfo.outputPath(file.suggestedFilename())
    await file.saveAs(path)
    return readFileSync(path)
  }
  const pdf = (await download('All pages as PDF')).toString('latin1')
  expect(pdf.startsWith('%PDF-1.4')).toBe(true)
  expect(pdf).toContain('/Type /Pages /Count 2')

  const json = JSON.parse(
    (await download('Page as .excalidraw')).toString('utf8'),
  )
  expect(json.type).toBe('excalidraw')
  expect(json.version).toBe(2)
  expect(Array.isArray(json.elements) && json.elements.length > 5).toBe(true)
  expect(json.appState).toBeTruthy()
  expect(typeof json.files).toBe('object')
})

test('EC-08 OCR on a 20-image page runs in the background, shows progress, and can be cancelled', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await createWorkspace(page, 'Placement Prep')
  for (let i = 1; i <= 20; i++)
    await pasteFile(page, `${GEN}/ocr-batch/slide-${i}.png`, 'image/png')
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.type === 'image').length,
      { timeout: 60_000 },
    )
    .toBe(20)
  const status = page
    .getByRole('status')
    .filter({ hasText: 'Reading text in images' })
  await expect(status).toBeVisible({ timeout: 30_000 })
  // Images are queued as they arrive, so the total climbs to 20 while OCR is already running.
  await expect(status).toContainText('/20', { timeout: 60_000 })

  // The UI stays responsive while OCR runs.
  await page.getByRole('button', { name: '+ Add page' }).click()
  await expect(page.locator('.page-list li')).toHaveCount(2)

  await status.getByRole('button', { name: 'Cancel' }).click()
  await expect(status).toHaveCount(0)
  const recognised = await page.evaluate(
    async () =>
      Object.keys(
        (await window.__wb.db.pages.toArray()).find(
          (p) => p.title === 'Untitled',
        )?.ocr ?? {},
      ).length,
  )
  expect(recognised).toBeLessThan(20)
})
