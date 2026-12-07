import { expect, test } from './fixtures'
import { createWorkspace, waitForCanvas } from './helpers'
// Regression: an edit made just before switching pages must not be lost (the canvas used to
// read the scene back after Excalidraw had already torn it down).
test('an edit made just before switching pages is saved', async ({ page }) => {
  await createWorkspace(page, 'X')
  await page.evaluate(() => {
    const api = window.__wb.getCanvasApi()
    if (!api) throw new Error('no api')
    window.__wb.addSkeletons(api, [
      { type: 'rectangle', x: 0, y: 0, width: 100, height: 50 },
    ] as never)
  })
  await page.getByRole('button', { name: '+ Add page' }).click()
  await waitForCanvas(page)
  await page.waitForTimeout(1500)
  const counts = await page.evaluate(async () =>
    (await window.__wb.db.pages.toArray()).map((p) => [
      p.title,
      p.canvas.elements.length,
    ]),
  )
  expect(counts).toContainEqual(['Untitled', 1])
})
