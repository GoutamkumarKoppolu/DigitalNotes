import { expect, test } from './fixtures'
import { createWorkspace, sceneElements } from './helpers'

// P3-03 — Meera on a tablet with a stylus. Real pen pressure and multi-touch can only be
// emulated through the Chrome DevTools Protocol, so this spec runs on Chromium only
// (playwright.config.ts). It is not part of the NF-04 cross-browser smoke set.

test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true })

test('P3-03 pressure-sensitive pen strokes, pinch-zoom, pan, touch-sized controls', async ({
  page,
}) => {
  await createWorkspace(page, 'ML Course')
  const cdp = await page.context().newCDPSession(page)
  const canvas = page.locator('.excalidraw .interactive')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('no canvas')

  await canvas.click({ position: { x: box.width - 40, y: box.height / 2 } })
  await page.keyboard.press('p') // freedraw tool
  const pen = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    i: number,
    force: number,
  ) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x: box.x + 200 + i * 12,
      y: box.y + 300 + Math.sin(i / 3) * 30,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      pointerType: 'pen',
      force,
    })
  await pen('mousePressed', 0, 0.1)
  for (let i = 1; i <= 20; i++) await pen('mouseMoved', i, 0.1 + i * 0.04)
  await pen('mouseReleased', 20, 0)
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.type === 'freedraw').length,
    )
    .toBe(1)
  const pressures =
    (await sceneElements(page)).find((e) => e.type === 'freedraw')?.pressures ??
    []
  expect(Math.max(...pressures) - Math.min(...pressures)).toBeGreaterThan(0.3)

  const zoom = () =>
    page.evaluate(
      () => window.__wb.getCanvasApi()?.getAppState().zoom.value ?? 0,
    )
  const scroll = () =>
    page.evaluate(() => window.__wb.getCanvasApi()?.getAppState().scrollX ?? 0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('v')

  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const fingers = (d: number) => [
    { x: cx - d, y: cy, id: 1 },
    { x: cx + d, y: cy, id: 2 },
  ]
  const zoomBefore = await zoom()
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: fingers(40),
  })
  for (let d = 60; d <= 200; d += 20)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: fingers(d),
    })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await expect.poll(zoom).toBeGreaterThan(zoomBefore * 1.5)

  const scrollBefore = await scroll()
  const both = (dx: number) => [
    { x: cx - 50 + dx, y: cy, id: 1 },
    { x: cx + 50 + dx, y: cy, id: 2 },
  ]
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: both(0),
  })
  for (let dx = 20; dx <= 200; dx += 20)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: both(dx),
    })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await expect.poll(scroll).not.toBe(scrollBefore) // two-finger pan

  for (const control of await page
    .locator(
      '.topbar button, .topbar summary, .sidebar button, .sidebar select',
    )
    .all()) {
    if (!(await control.isVisible())) continue
    const b = await control.boundingBox()
    expect(
      Math.min(b?.width ?? 0, b?.height ?? 0),
      (await control.textContent()) ?? '',
    ).toBeGreaterThanOrEqual(40)
  }
})
