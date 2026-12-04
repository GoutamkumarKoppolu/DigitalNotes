import { expect, test } from './fixtures'
import { createWorkspace } from './helpers'

// NF-01: smooth with 2,000 elements and 50 images. Chromium only (CPU throttling via CDP).

test('NF-01 pan/zoom a 2,000-element page with 50 images at 4× CPU throttle', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await createWorkspace(page, 'Perf')
  await page.evaluate(async () => {
    const api = window.__wb.getCanvasApi()
    if (!api) throw new Error('no canvas')
    const skeletons: unknown[] = []
    for (let i = 0; i < 1950; i++) {
      const type = (['rectangle', 'ellipse', 'diamond'] as const)[i % 3]
      skeletons.push({
        type,
        x: (i % 50) * 140,
        y: Math.floor(i / 50) * 110,
        width: 120,
        height: 80,
        backgroundColor: '#a5d8ff',
        fillStyle: 'solid',
      })
    }
    for (let i = 0; i < 50; i++) {
      const c = document.createElement('canvas')
      c.width = 200
      c.height = 120
      const g = c.getContext('2d')
      if (!g) throw new Error('no 2d')
      g.fillStyle = `hsl(${i * 7}, 70%, 60%)`
      g.fillRect(0, 0, 200, 120)
      const id = `perf-image-${i}`.padEnd(64, '0')
      api.addFiles([
        {
          id: id as never,
          mimeType: 'image/png',
          dataURL: c.toDataURL('image/png') as never,
          created: Date.now(),
        },
      ])
      skeletons.push({
        type: 'image',
        fileId: id,
        x: (i % 10) * 220,
        y: 4600 + Math.floor(i / 10) * 140,
        width: 200,
        height: 120,
      })
    }
    window.__wb.addSkeletons(api, skeletons as never)
    api.scrollToContent(undefined, { fitToViewport: true })
  })
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__wb.getCanvasApi()?.getSceneElements().length,
      ),
    )
    .toBe(2000)

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __longTasks: number[] }
    w.__frames = []
    w.__longTasks = []
    let last = performance.now()
    const tick = (t: number) => {
      w.__frames.push(t - last)
      last = t
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    new PerformanceObserver((list) =>
      list.getEntries().forEach((e) => w.__longTasks.push(e.duration)),
    ).observe({ type: 'longtask', buffered: false })
  })

  const box = await page.locator('.excalidraw .interactive').boundingBox()
  if (!box) throw new Error('no canvas')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  const pan = (i: number) =>
    page.mouse.wheel(i % 2 ? 40 : -30, i % 3 ? 30 : -40)
  const reset = () =>
    page.evaluate(() => {
      const w = window as unknown as {
        __frames: number[]
        __longTasks: number[]
      }
      w.__frames = []
      w.__longTasks = []
    })
  const read = () =>
    page.evaluate(() => {
      const w = window as unknown as {
        __frames: number[]
        __longTasks: number[]
      }
      return { frames: [...w.__frames], longTasks: [...w.__longTasks] }
    })

  for (let i = 0; i < 10; i++) await pan(i) // warm-up: first paint at throttle builds caches
  await page.waitForTimeout(500)
  await reset()
  for (let i = 0, end = Date.now() + 3000; Date.now() < end; i++) {
    await pan(i)
    await page.waitForTimeout(30)
  }
  const panning = await read()
  for (let i = 0, end = Date.now() + 2000; Date.now() < end; i++) {
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, i % 2 ? -20 : 20) // zoom
    await page.keyboard.up('Control')
    await page.waitForTimeout(30)
  }
  const all = await read()
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })

  const median = [...all.frames].sort((a, b) => a - b)[
    Math.floor(all.frames.length / 2)
  ]
  const longestPan = Math.max(0, ...panning.longTasks)
  testInfo(
    `median frame ${median.toFixed(1)} ms over ${all.frames.length} frames; longest task while panning ${longestPan.toFixed(0)} ms; overall ${Math.max(0, ...all.longTasks).toFixed(0)} ms`,
  )
  expect(median).toBeLessThan(33)
  expect(longestPan).toBeLessThan(200) // NF-01: "no long task > 200 ms during pan"
})

const testInfo = (msg: string) =>
  test.info().annotations.push({ type: 'perf', description: msg })
