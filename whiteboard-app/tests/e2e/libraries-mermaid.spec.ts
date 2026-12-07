import type { Page } from '@playwright/test'
import { EDITABLE, PICTURE } from '../../src/app/mermaidExamples'
import { expect, test } from './fixtures'
import { createWorkspace, sceneElements, waitForCanvas } from './helpers'

// Mermaid cheat sheet, community libraries and the cloud-services shapes (DECISIONS 2026-12-07).

const more = async (page: Page, item: string) => {
  await page.locator('summary', { hasText: 'More' }).click()
  await page.getByRole('button', { name: item }).click()
}

test.describe('Mermaid cheat sheet', () => {
  // Excalidraw logs its fallback to a picture (class/ER/state diagrams) as an error.
  test.use({ allowConsoleErrors: [/Error processing Mermaid diagram/] })

  test('every cheat-sheet example opens in the Mermaid dialog and inserts', async ({
    page,
  }) => {
    test.setTimeout(240_000)
    await createWorkspace(page, 'Diagrams')
    const ttd = page.locator('.ttd-dialog')
    for (const [examples, editable] of [
      [EDITABLE, true],
      [PICTURE, false],
    ] as const)
      for (const ex of examples) {
        const before = (await sceneElements(page)).length
        await more(page, 'Mermaid cheat sheet')
        await page
          .getByRole('dialog', { name: 'Mermaid cheat sheet' })
          .getByRole('button', { name: `Try the ${ex.title} example` })
          .click()
        await expect(ttd).toBeVisible()
        await expect(ttd.locator('textarea')).toHaveValue(ex.code) // filled in for the user
        await expect(ttd.locator('canvas').first()).toBeVisible({
          timeout: 30_000,
        }) // the live preview
        await ttd.getByRole('button', { name: /insert/i }).click()
        await expect(ttd).toBeHidden()
        await expect
          .poll(async () => (await sceneElements(page)).length)
          .toBeGreaterThan(before)
        const added = (await sceneElements(page)).slice(before)
        if (editable)
          expect(
            added.some((e) => e.type === 'image'),
            ex.title,
          ).toBe(false)
        else expect(added.map((e) => e.type)).toEqual(['image'])
      }

    // The flowchart example uses the shapes the cheat sheet promises.
    await page.evaluate(() => {
      const api = window.__wb.getCanvasApi()
      api?.resetScene()
    })
    await more(page, 'Mermaid cheat sheet')
    await page
      .getByRole('button', { name: 'Try the Flowchart example' })
      .click()
    await expect(ttd.locator('canvas').first()).toBeVisible({ timeout: 30_000 })
    await ttd.getByRole('button', { name: /insert/i }).click()
    await expect
      .poll(async () => new Set((await sceneElements(page)).map((e) => e.type)))
      .toEqual(new Set(['rectangle', 'diamond', 'ellipse', 'arrow', 'text']))
  })
})

test('"Browse libraries" opens the bundled community libraries; an added one stays added', async ({
  page,
  context,
}) => {
  await createWorkspace(page, 'Wireframes')
  await page.evaluate(() =>
    window.__wb
      .getCanvasApi()
      ?.toggleSidebar({ name: 'default', tab: 'library', force: true }),
  )
  let popup = false
  context.on('page', () => (popup = true))
  await page.locator('.library-menu-browse-button').click()
  const dialog = page.getByRole('dialog', { name: 'Community libraries' })
  await expect(dialog).toBeVisible()
  expect(popup).toBe(false) // no trip to another site

  await dialog
    .getByRole('searchbox', { name: 'Search community libraries' })
    .fill('C4')
  await dialog.getByRole('button', { name: 'Add C4 Architecture' }).click()
  await expect(
    dialog.getByRole('button', { name: 'Add C4 Architecture' }),
  ).toHaveText('Added ✓')
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (
          ((await window.__wb.db.settings.get('library'))?.value ?? []) as {
            id: string
          }[]
        ).some((i) => i.id.startsWith('c-')),
      ),
    )
    .toBe(true)

  // Let font downloads started by the panels finish, so the reload doesn't abort them (Firefox
  // logs an aborted download as an error), as waitForCanvas does.
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.reload()
  await waitForCanvas(page)
  await more(page, 'Community libraries…')
  await dialog
    .getByRole('searchbox', { name: 'Search community libraries' })
    .fill('C4')
  await expect(
    dialog.getByRole('button', { name: 'Add C4 Architecture' }),
  ).toHaveText('Added ✓')
})

test('no company logo sets are bundled', async ({ page }) => {
  const res = await page.request.get('/libraries/index.json')
  const names = ((await res.json()) as { name: string }[]).map((l) => l.name)
  expect(names.length).toBeGreaterThan(20)
  expect(
    names.filter((n) =>
      /\b(aws|azure|google|gcp|microsoft|oracle|logos?)\b/i.test(n),
    ),
  ).toEqual([])
})

test('cloud services come with AWS, Azure and Google Cloud names', async ({
  page,
}) => {
  await createWorkspace(page, 'Cloud Course')
  for (const name of ['AWS Lambda', 'Azure Functions', 'Cloud Run functions']) {
    await page.keyboard.press('ControlOrMeta+k')
    const palette = page.getByRole('dialog', { name: 'Commands' })
    await palette.getByRole('combobox', { name: 'Type a command' }).fill(name)
    await expect(palette.getByRole('option').first()).toContainText(name)
    await page.keyboard.press('Enter')
    await expect
      .poll(async () =>
        (await sceneElements(page)).some((e) => e.text === name),
      )
      .toBe(true)
  }
})

test('Shapes tab: every shape has a visible name, grouped; click or drag adds it', async ({
  page,
}) => {
  await createWorkspace(page, 'System design')
  await page.evaluate(() =>
    window.__wb
      .getCanvasApi()
      ?.toggleSidebar({ name: 'default', tab: 'shapes', force: true }),
  )
  const panel = page.locator('.shapes-panel')
  const databases = panel.getByRole('list', { name: 'Databases & storage' })
  await expect(databases.getByText('Database (SQL)')).toBeVisible()
  await expect(
    panel.getByRole('list', { name: 'Networking & edge' }).getByText('Router'),
  ).toBeVisible()
  await expect(databases.locator('img').first()).toBeVisible() // a drawn preview

  // The list is taller than the sidebar, so the panel scrolls within it (not the page).
  const sizes = await panel.evaluate((p) => ({
    client: p.clientHeight,
    scroll: p.scrollHeight,
    window: window.innerHeight,
  }))
  expect(sizes.client).toBeLessThanOrEqual(sizes.window)
  expect(sizes.scroll).toBeGreaterThan(sizes.client)
  await panel.evaluate((p) => p.scrollTo(0, p.scrollHeight))
  await expect(
    panel.getByText('Cloud services – Google Cloud names'),
  ).toBeInViewport()

  // Search reaches the collapsed provider sets too.
  await panel.getByRole('searchbox', { name: 'Search shapes' }).fill('lambda')
  await panel.getByRole('button', { name: 'Add AWS Lambda' }).click()
  await expect
    .poll(async () =>
      (await sceneElements(page)).some((e) => e.text === 'AWS Lambda'),
    )
    .toBe(true)

  // Drag onto the board, like the Library panel. The drag events are sent directly: Playwright's
  // mouse drag carries no drag data in WebKit. This still runs our drag data through
  // Excalidraw's own drop handling.
  await panel
    .getByRole('searchbox', { name: 'Search shapes' })
    .fill('object storage')
  const before = (await sceneElements(page)).length
  await page.evaluate(() => {
    const tile = document.querySelector('[aria-label="Add Object storage"]')
    const board = document.querySelector('.excalidraw canvas.interactive')
    if (!tile || !board) throw new Error('missing tile or board')
    const data = new DataTransfer()
    tile.dispatchEvent(
      new DragEvent('dragstart', { dataTransfer: data, bubbles: true }),
    )
    const r = board.getBoundingClientRect()
    for (const type of ['dragover', 'drop'])
      board.dispatchEvent(
        new DragEvent(type, {
          dataTransfer: data,
          bubbles: true,
          cancelable: true,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        }),
      )
  })
  await expect
    .poll(async () => (await sceneElements(page)).length)
    .toBeGreaterThan(before)
})
