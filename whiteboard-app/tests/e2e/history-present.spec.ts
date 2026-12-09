import type { Page } from '@playwright/test'
import {
  connectViaGitHub,
  createWorkspace,
  sceneElements,
  waitForCanvas,
} from './helpers'
import { expect, MARKER, test } from './github'

// Phase 4: P2-08 (present), P2-09 (page links + laser), P3-09 (history), P3-10 (compare).

const more = async (page: Page, item: string) => {
  await page.locator('summary', { hasText: 'More' }).click()
  await page.getByRole('button', { name: item }).click()
}
const command = async (page: Page, text: string) => {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox', { name: 'Type a command' }).fill(text)
  await page.keyboard.press('Enter')
}
const addShapes = (page: Page, skeletons: unknown[]) =>
  page.evaluate((s) => {
    const api = window.__wb.getCanvasApi()
    if (!api) throw new Error('no canvas')
    const made = window.__wb.addSkeletons(api, s as never)
    api.scrollToContent(undefined, {
      fitToViewport: true,
      viewportZoomFactor: 0.7,
    })
    return made.map((e) => e.id)
  }, skeletons)
const viewCenter = (page: Page) =>
  page.evaluate(() => {
    const s = window.__wb.getCanvasApi()?.getAppState()
    if (!s) throw new Error('no canvas')
    return {
      x: s.width / 2 / s.zoom.value - s.scrollX,
      y: s.height / 2 / s.zoom.value - s.scrollY,
      zoom: s.zoom.value,
    }
  })

test('P2-08 present from frames in order; Esc returns to the previous view', async ({
  page,
}) => {
  await createWorkspace(page, 'Payments Platform Design')
  const names = ['2 Components', '1 Context', '3 Data flow'] // created out of order on purpose
  const skeletons = names.flatMap((name, i) => [
    {
      id: `box${i}`,
      type: 'rectangle',
      x: i * 900,
      y: 0,
      width: 400,
      height: 250,
      label: { text: name },
    },
    { type: 'frame', name, children: [`box${i}`] },
  ])
  await addShapes(page, skeletons)
  const centerOf = async (name: string) => {
    const f = (
      await page.evaluate(
        () =>
          window.__wb
            .getCanvasApi()
            ?.getSceneElements()
            .filter((e) => e.type === 'frame')
            .map((e) => ({
              name: 'name' in e ? e.name : '',
              x: e.x,
              y: e.y,
              w: e.width,
              h: e.height,
            })) ?? [],
      )
    ).find((x) => x.name === name)
    if (!f) throw new Error(`no frame ${name}`)
    return { x: f.x + f.w / 2, y: f.y + f.h / 2 }
  }
  const before = await viewCenter(page)

  await more(page, 'Present')
  const bar = page.getByRole('status', { name: 'Presentation' })
  await expect(bar).toContainText('Slide 1 / 3 · 1 Context')
  const near = async (name: string) => {
    const c = await centerOf(name)
    let last = ''
    await expect
      .poll(async () => {
        const v = await viewCenter(page)
        last = JSON.stringify({ view: v, frame: c })
        return Math.hypot(v.x - c.x, v.y - c.y) < 60
      })
      .toBe(true)
      .catch((e: unknown) => {
        throw new Error(`view not centred on "${name}": ${last}`, { cause: e })
      })
  }
  await near('1 Context')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(bar).toContainText('Slide 3 / 3 · 3 Data flow')
  await near('3 Data flow')
  await page.keyboard.press('ArrowLeft')
  await expect(bar).toContainText('Slide 2 / 3 · 2 Components')
  await near('2 Components')
  await expect(page.locator('.sidebar')).toBeHidden()

  await page.keyboard.press('Escape')
  await expect(bar).toHaveCount(0)
  await expect(page.locator('.sidebar')).toBeVisible()
  // The canvas returns to its old size only once the browser has left full screen.
  await expect
    .poll(async () => {
      const after = await viewCenter(page)
      return (
        Math.abs(after.x - before.x) < 2 &&
        Math.abs(after.zoom - before.zoom) < 0.01
      )
    })
    .toBe(true)
})

test('P2-09 page links with backlinks, and a laser pointer that leaves nothing behind', async ({
  page,
}) => {
  await createWorkspace(page, 'Payments Platform Design')
  // "Cache Design" page first, then back to the overview page.
  await page.evaluate(async () => {
    const [ws] = await window.__wb.db.workspaces.toArray()
    await window.__wb.repo.addPage(ws.id, 'Cache Design')
  })
  await page.reload()
  await waitForCanvas(page)
  const [boxId] = await addShapes(page, [
    {
      id: 'cache',
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 200,
      height: 100,
      label: { text: 'Cache' },
    },
  ])
  await page.evaluate(
    (id) =>
      window.__wb
        .getCanvasApi()
        ?.updateScene({ appState: { selectedElementIds: { [id]: true } } }),
    boxId,
  )
  await command(page, 'link selection')
  await page
    .getByRole('dialog', { name: 'Link selection to a page' })
    .getByRole('button', { name: 'Cache Design' })
    .click()
  await expect
    .poll(
      async () =>
        (await page.evaluate(
          (id) =>
            window.__wb
              .getCanvasApi()
              ?.getSceneElements()
              .find((e) => e.id === id)?.link,
          boxId,
        )) ?? '',
    )
    .toMatch(/^\/\?page=/)
  // Excalidraw ignores link-icon clicks on a selected shape.
  await page.evaluate(() =>
    window.__wb
      .getCanvasApi()
      ?.updateScene({ appState: { selectedElementIds: {} } }),
  )
  await page.waitForTimeout(700) // autosave, so page.links is stored

  // Click the link icon Excalidraw draws just outside the shape's top-right corner.
  const icon = await page.evaluate((id) => {
    const api = window.__wb.getCanvasApi()
    const el = api?.getSceneElements().find((e) => e.id === id)
    if (!api || !el) throw new Error('no element')
    const s = api.getAppState()
    return {
      x: (el.x + el.width + s.scrollX) * s.zoom.value + s.offsetLeft + 8,
      y: (el.y + s.scrollY) * s.zoom.value + s.offsetTop - 8,
    }
  }, boxId)
  // Excalidraw treats it as a link click only after the pointer has hovered over the icon.
  await page.mouse.move(icon.x - 30, icon.y + 30)
  await page.mouse.move(icon.x, icon.y, { steps: 5 })
  await page.mouse.click(icon.x, icon.y)
  await expect(
    page
      .getByRole('tablist', { name: 'Open pages' })
      .getByRole('tab', { selected: true }),
  ).toHaveText('Cache Design')
  await waitForCanvas(page)
  await expect(page.getByRole('group', { name: 'Linked from' })).toContainText(
    'Untitled',
  )

  // Laser strokes fade and are not part of the scene.
  const count = (await sceneElements(page)).length
  const canvas = page.locator('.excalidraw .interactive')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('no canvas')
  await canvas.click({ position: { x: box.width - 40, y: box.height / 2 } })
  await page.keyboard.press('k')
  await page.mouse.move(box.x + 200, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + 400, box.y + 300, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(800)
  expect((await sceneElements(page)).length).toBe(count)
  const stored = await page.evaluate(
    async () =>
      (await window.__wb.db.pages.toArray()).find(
        (p) => p.title === 'Cache Design',
      )?.canvas.elements.length,
  )
  expect(stored).toBe(count)
})

// --- GitHub-backed history ---------------------------------------------------------------

const syncDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Save to GitHub' })

async function sync(page: Page, first: boolean) {
  const topbar = page.locator('.topbar')
  if (!first)
    await topbar.getByRole('button', { name: 'Save to GitHub' }).click()
  else {
    // Signed out: the top bar offers Connect, and the Save dialog opens on return.
    await connectViaGitHub(
      page,
      topbar.getByRole('button', { name: 'Connect GitHub', exact: true }),
    )
    await syncDialog(page)
      .getByRole('button', { name: 'Use meera/courses' })
      .click()
  }
  await syncDialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(syncDialog(page).getByRole('status')).toContainText('Synced ✓')
  await syncDialog(page).getByRole('button', { name: 'Done' }).click()
}

async function writeNotes(page: Page, text: string) {
  await page.getByRole('tab', { name: 'Write' }).click()
  await page.getByLabel('Notes (Markdown)').fill(text)
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await page.waitForTimeout(600)
}

test('P3-09 go back in time: preview is read-only, restore is local until the next sync', async ({
  page,
  github,
}) => {
  test.setTimeout(180_000)
  await github.addRepo('meera/courses', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'meera/courses')
  await createWorkspace(page, 'ML Course')
  for (const [i, text] of [
    'v1: perceptron',
    'v2: backprop',
    'v3: dropout',
  ].entries()) {
    await writeNotes(page, text)
    await sync(page, i === 0)
  }

  await more(page, 'Page history…')
  const history = page.getByRole('dialog', { name: /History of/ })
  const versions = history
    .getByRole('list', { name: 'Versions' })
    .getByRole('listitem')
  await expect(versions).toHaveCount(3)
  await versions
    .last()
    .getByRole('button', { name: /Preview/ })
    .click()
  await expect(
    history.getByRole('img', { name: 'Read-only preview of this version' }),
  ).toBeVisible()
  const writesBefore = github.requests.filter((r) => r.method !== 'GET').length
  await history.getByRole('button', { name: 'Restore this version' }).click()
  await expect(page.locator('.notice')).toContainText('Version restored')
  await expect(page.locator('.notes-preview')).toContainText('v1: perceptron')

  await page
    .locator('.topbar')
    .getByRole('button', { name: 'Save to GitHub' })
    .click()
  await expect(syncDialog(page).locator('.file-list')).toContainText(
    'workspaces/ml-course/pages/untitled/page.json',
    { useInnerText: false },
  )
  await expect(
    syncDialog(page).getByRole('button', { name: 'Push' }),
  ).toBeVisible()
  expect(github.requests.filter((r) => r.method !== 'GET').length).toBe(
    writesBefore,
  ) // nothing pushed yet
})

test('P3-10 compare two versions: counts of added, removed, moved and edited', async ({
  page,
  github,
}) => {
  test.setTimeout(180_000)
  await github.addRepo('meera/courses', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'meera/courses')
  await createWorkspace(page, 'ML Course')
  const [a] = await addShapes(page, [
    { id: 'keep', type: 'rectangle', x: 0, y: 0, width: 200, height: 100 },
    { id: 'drop', type: 'ellipse', x: 300, y: 0, width: 120, height: 80 },
    { id: 'restyle', type: 'diamond', x: 0, y: 200, width: 120, height: 80 },
  ])
  await page.waitForTimeout(700)
  await sync(page, true)

  // Version 2: move one, delete one, restyle one, add one.
  await page.evaluate((keepId) => {
    const api = window.__wb.getCanvasApi()
    if (!api) throw new Error('no canvas')
    const els = api.getSceneElementsIncludingDeleted()
    const byType = (t: string) => els.find((e) => e.type === t)
    const drop = byType('ellipse')
    const restyle = byType('diamond')
    api.updateScene({
      elements: els.map((e) =>
        e.id === keepId
          ? { ...e, x: e.x + 150, version: e.version + 1 }
          : e.id === drop?.id
            ? { ...e, isDeleted: true, version: e.version + 1 }
            : e.id === restyle?.id
              ? { ...e, strokeColor: '#e03131', version: e.version + 1 }
              : e,
      ),
    })
    window.__wb.addSkeletons(api, [
      { type: 'rectangle', x: 600, y: 300, width: 100, height: 60 },
    ] as never)
  }, a)
  await page.waitForTimeout(700)
  await sync(page, false)

  await more(page, 'Page history…')
  const history = page.getByRole('dialog', { name: /History of/ })
  const boxes = history.getByRole('checkbox')
  await expect(boxes).toHaveCount(2)
  await boxes.nth(0).check()
  await boxes.nth(1).check()
  await history.getByRole('button', { name: 'Compare selected' }).click()
  await expect(history.locator('.diff-summary')).toHaveText(
    '1 added · 1 removed · 1 moved, 1 edited',
  )
  await expect(
    history.getByRole('img', { name: 'Changes between the two versions' }),
  ).toBeVisible()
})
