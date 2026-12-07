import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  createWorkspace,
  sceneElements,
  waitForCanvas,
  waitForSave,
} from './helpers'

// P2 — Arjun, backend engineer designing a payments platform (03-TEST-SCENARIOS §4).

/** Viewport coordinates of an element's centre. */
const centerOf = (page: Page, id: string) =>
  page.evaluate((id) => {
    const api = window.__wb.getCanvasApi()
    const el = api?.getSceneElements().find((e) => e.id === id)
    if (!api || !el) throw new Error(`no element ${id}`)
    const s = api.getAppState()
    return {
      x: (el.x + el.width / 2 + s.scrollX) * s.zoom.value + s.offsetLeft,
      y: (el.y + el.height / 2 + s.scrollY) * s.zoom.value + s.offsetTop,
    }
  }, id)

async function drawFlowchart(page: Page) {
  return page.evaluate(() => {
    const api = window.__wb.getCanvasApi()
    if (!api) throw new Error('no canvas')
    const box = (
      id: string,
      type: 'rectangle' | 'diamond',
      x: number,
      y: number,
      text: string,
    ) => ({
      id,
      type,
      x,
      y,
      width: 180,
      height: type === 'diamond' ? 110 : 70,
      backgroundColor: '#a5d8ff',
      fillStyle: 'solid' as const,
      label: { text },
    })
    const arrow = (from: string, to: string, x: number, y: number) => ({
      type: 'arrow' as const,
      x,
      y,
      start: { id: from },
      end: { id: to },
    })
    const created = window.__wb.addSkeletons(api, [
      box('start', 'rectangle', 0, 0, 'Start'),
      box('validate', 'rectangle', 0, 140, 'Validate payment'),
      box('fraud', 'diamond', 0, 280, 'Fraud?'),
      box('reject', 'rectangle', -260, 460, 'Reject'),
      box('charge', 'rectangle', 260, 460, 'Charge card'),
      box('end', 'rectangle', 0, 620, 'End'),
      arrow('start', 'validate', 90, 70),
      arrow('validate', 'fraud', 90, 210),
      arrow('fraud', 'charge', 180, 335),
      arrow('reject', 'end', -170, 530),
      arrow('charge', 'end', 350, 530),
    ] as never)
    api.scrollToContent(undefined, {
      fitToViewport: true,
      viewportZoomFactor: 0.8,
    })
    const id = (label: string) =>
      (
        created.find((e) => e.type === 'text' && e.text === label) as
          { containerId?: string } | undefined
      )?.containerId ?? ''
    return { fraudId: id('Fraud?'), rejectId: id('Reject') }
  })
}

test('P2-01 flowchart connectors stay attached when a shape moves', async ({
  page,
}) => {
  await createWorkspace(page, 'Payments Platform Design')
  const { fraudId, rejectId } = await drawFlowchart(page)

  // Draw the Fraud? → Reject connector by hand as an elbow arrow, like a user would.
  const canvas = page.locator('.excalidraw .interactive')
  const area = await canvas.boundingBox()
  if (!area) throw new Error('no canvas')
  await canvas.click({ position: { x: area.width - 40, y: area.height / 2 } }) // focus the canvas (empty spot)
  // Excalidraw: 'A' picks the arrow tool, pressing it again cycles sharp → curved → elbow.
  const arrowType = () =>
    page.evaluate(
      () => window.__wb.getCanvasApi()?.getAppState().currentItemArrowType,
    )
  await page.keyboard.press('a')
  for (let i = 0; i < 3 && (await arrowType()) !== 'elbow'; i++)
    await page.keyboard.press('a')
  expect(await arrowType()).toBe('elbow')
  const from = await centerOf(page, fraudId)
  const to = await centerOf(page, rejectId)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 })
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await page.keyboard.press('v')
  const elbow = await page.evaluate(
    ({ fraudId, rejectId }) =>
      window.__wb
        .getCanvasApi()
        ?.getSceneElements()
        .find(
          (e) =>
            e.type === 'arrow' &&
            'elbowed' in e &&
            e.elbowed &&
            e.startBinding?.elementId === fraudId &&
            e.endBinding?.elementId === rejectId,
        )?.id,
    { fraudId, rejectId },
  )
  expect(elbow, 'elbow arrow bound from Fraud? to Reject').toBeTruthy()

  const before = await sceneElements(page)
  const arrowsToFraud = before.filter(
    (e) =>
      e.type === 'arrow' &&
      (e.startBinding === fraudId || e.endBinding === fraudId),
  )
  expect(arrowsToFraud).toHaveLength(3)

  const c = await centerOf(page, fraudId)
  await page.mouse.move(c.x, c.y)
  await page.mouse.down()
  // Move like a hand does: small steps a frame apart. WebKit drops moves sent in one burst,
  // which ended the drag short in CI.
  for (let dx = 10; dx <= 200; dx += 10) {
    await page.mouse.move(c.x + dx, c.y)
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(200)
  await page.mouse.up()

  // Excalidraw applies the last pointer moves on the next frames; wait for the drag to land.
  const fraudBefore = before.find((e) => e.id === fraudId)
  const movedBy = async () =>
    ((await sceneElements(page)).find((e) => e.id === fraudId)?.x ?? 0) -
    (fraudBefore?.x ?? 0)
  await expect.poll(movedBy).toBeGreaterThan(100)
  const after = await sceneElements(page)
  for (const a of arrowsToFraud) {
    const moved = after.find((e) => e.id === a.id)
    expect(moved?.startBinding).toBe(a.startBinding)
    expect(moved?.endBinding).toBe(a.endBinding)
    expect(JSON.stringify([moved?.x, moved?.y, moved?.points])).not.toBe(
      JSON.stringify([a.x, a.y, a.points]),
    )
  }
})

test('P2-02 styling and layout tools, with exact undo/redo', async ({
  page,
}) => {
  await createWorkspace(page, 'Payments Platform Design')
  await page.evaluate(() => {
    const api = window.__wb.getCanvasApi()
    if (!api) throw new Error('no canvas')
    window.__wb.addSkeletons(
      api,
      [0, 1, 2, 3].map((i) => ({
        type: 'rectangle' as const,
        x: i * 37,
        y: i * 90 + (i === 3 ? 60 : 0),
        width: 140,
        height: 60,
        backgroundColor: '#b2f2bb',
        fillStyle: 'solid' as const,
      })),
    )
    api.scrollToContent(undefined, {
      fitToViewport: true,
      viewportZoomFactor: 0.6,
    })
  })
  const snapshot = async () =>
    (await sceneElements(page)).map(({ x, y, groupIds, locked }) => ({
      x,
      y,
      groupIds,
      locked,
    }))
  const states = [await snapshot()]

  await page
    .locator('.excalidraw .interactive')
    .click({ position: { x: 10, y: 10 } })
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft') // align left
  await expect
    .poll(async () => new Set((await snapshot()).map((e) => e.x)).size)
    .toBe(1)
  states.push(await snapshot())
  await page.keyboard.press('Alt+v') // distribute vertically
  await expect.poll(snapshot).not.toEqual(states[1])
  states.push(await snapshot())
  await page.keyboard.press('ControlOrMeta+g') // group
  await expect
    .poll(
      async () =>
        new Set((await snapshot()).map((e) => e.groupIds.join())).size,
    )
    .toBe(1)
  states.push(await snapshot())

  await page.keyboard.press('ControlOrMeta+Shift+l') // lock
  await expect
    .poll(async () => (await snapshot()).every((e) => e.locked))
    .toBe(true)
  const locked = await snapshot()
  const id = (await sceneElements(page))[0].id
  const c = await centerOf(page, id)
  await page.mouse.move(c.x, c.y)
  await page.mouse.down()
  await page.mouse.move(c.x + 150, c.y + 150, { steps: 6 })
  await page.mouse.up()
  expect(await snapshot()).toEqual(locked)

  // Locked elements cannot be selected, so undo is how the lock comes off here.
  await page.keyboard.press('ControlOrMeta+z') // undo lock
  await expect.poll(snapshot).toEqual(states[3])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(snapshot).toEqual(states[2])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(snapshot).toEqual(states[1])
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(snapshot).toEqual(states[2])
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(snapshot).toEqual(states[3])

  // Frame tool: a named region around the group.
  await page.keyboard.press('Escape')
  await page.keyboard.press('f')
  const box = await page.locator('.excalidraw .interactive').boundingBox()
  if (!box) throw new Error('no canvas')
  await page.mouse.move(box.x + 30, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 30, box.y + box.height - 30, {
    steps: 8,
  })
  await page.mouse.up()
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.type === 'frame').length,
    )
    .toBe(1)
})

test('P2-03 export PNG/SVG/JSON and round-trip the SVG', async ({
  page,
}, testInfo) => {
  await createWorkspace(page, 'Payments Platform Design')
  await drawFlowchart(page)
  await waitForSave(page)

  const download = async (item: string) => {
    await page.locator('summary', { hasText: 'Export' }).click()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: item }).click(),
    ])
    const path = testInfo.outputPath(file.suggestedFilename())
    await file.saveAs(path)
    return path
  }

  const png = readFileSync(await download('Page as PNG'))
  const bounds = await page.evaluate(() => {
    const els = window.__wb.getCanvasApi()?.getSceneElements() ?? []
    const xs = els.flatMap((e) => [e.x, e.x + e.width])
    const ys = els.flatMap((e) => [e.y, e.y + e.height])
    return {
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys),
    }
  })
  const [pngW, pngH] = [png.readUInt32BE(16), png.readUInt32BE(20)]
  const padding = 10 // Excalidraw's default export padding
  expect(Math.abs(pngW - (bounds.w + 2 * padding) * 2)).toBeLessThan(12)
  expect(Math.abs(pngH - (bounds.h + 2 * padding) * 2)).toBeLessThan(12)

  const svgPath = await download('Page as SVG')
  const svg = readFileSync(svgPath, 'utf8')
  expect(svg).toContain('application/vnd.excalidraw+json')
  expect(svg).not.toMatch(/<script/i)

  const json = JSON.parse(readFileSync(await download('Page as JSON'), 'utf8'))
  expect(json.formatVersion).toBe(1)
  expect(json.canvas.elements.length).toBeGreaterThan(5)

  const original = (await sceneElements(page)).map(({ type, x, y, text }) => ({
    type,
    x,
    y,
    text,
  }))
  await page.getByLabel('Choose files to import').setInputFiles(svgPath)
  await expect(
    page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab'),
  ).toHaveCount(2)
  await waitForCanvas(page)
  // Same elements: types and text exact; positions within 2 px (bound arrows re-attach on load).
  const signature = (
    els: { type: string; x: number; y: number; text?: string }[],
  ) => els.map((e) => `${e.type}|${e.text ?? ''}`).sort()
  await expect
    .poll(async () => signature(await sceneElements(page)))
    .toEqual(signature(original))
  const imported = await sceneElements(page)
  for (const o of original) {
    const match = imported.find(
      (e) =>
        e.type === o.type &&
        e.text === o.text &&
        Math.abs(e.x - o.x) <= 2 &&
        Math.abs(e.y - o.y) <= 2,
    )
    expect(match, `${o.type} "${o.text ?? ''}" at ${o.x},${o.y}`).toBeTruthy()
  }
})
