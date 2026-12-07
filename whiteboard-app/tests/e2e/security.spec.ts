import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { createWorkspace, GEN, sceneElements } from './helpers'

// The implied fourth actor: an attacker sharing hostile files (03-TEST-SCENARIOS §2, §7).
// The fixtures' dialog guard fails any test in which an alert/confirm/prompt fires.

const XSS = 'tests/fixtures/malicious/xss'

async function expectNoActiveContent(page: Page) {
  const found = await page.evaluate(() => ({
    scripts: document.querySelectorAll('#root script').length,
    handlers: [...document.querySelectorAll('#root *')].filter((el) =>
      [...el.attributes].some((a) => a.name.startsWith('on')),
    ).length,
    jsLinks: [...document.querySelectorAll('#root [href], #root [src]')].filter(
      (el) =>
        /^\s*javascript:/i.test(
          el.getAttribute('href') ?? el.getAttribute('src') ?? '',
        ),
    ).length,
    iframes: document.querySelectorAll('#root iframe').length,
  }))
  expect(found).toEqual({ scripts: 0, handlers: 0, jsLinks: 0, iframes: 0 })
}

test('SEC-T06 hostile Markdown, SVG and pasted HTML stay inert', async ({
  page,
}) => {
  await createWorkspace(page, 'Evil Inputs')

  await page
    .getByLabel('Notes (Markdown)')
    .fill(readFileSync(`${XSS}/markdown-script.md`, 'utf8'))
  await page.getByRole('tab', { name: 'Preview' }).click()
  const preview = page.locator('.notes-preview')
  await expect(preview.getByRole('heading', { name: 'Notes' })).toBeVisible()
  await expect(preview.getByRole('link', { name: 'safe link' })).toHaveCount(0) // raw HTML is not rendered
  for (const link of await preview.locator('a').all())
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expectNoActiveContent(page)

  // SVGs that are not drawings become plain images: rasterised, so scripts never run.
  const images = async () =>
    (await sceneElements(page)).filter((e) => e.type === 'image').length
  for (const svg of ['svg-script.svg', 'svg-onload.svg']) {
    const before = await images()
    await page
      .getByLabel('Choose files to import')
      .setInputFiles(`${XSS}/${svg}`)
    await expect.poll(images, svg).toBe(before + 1)
  }
  // <foreignObject>: Chromium/WebKit taint the canvas, so it is refused with a clear message;
  // Firefox rasterises it safely. Either way nothing in it runs.
  await page
    .getByLabel('Choose files to import')
    .setInputFiles(`${XSS}/svg-foreign.svg`)
  const refused = page.locator('.notice.error', {
    hasText: 'cannot be safely converted',
  })
  await expect
    .poll(async () => (await refused.count()) > 0 || (await images()) === 3)
    .toBe(true)
  const mimes = await page.evaluate(async () =>
    (await window.__wb.db.assets.toArray()).map((a) => a.mimeType),
  )
  expect(mimes.every((m) => m === 'image/webp' || m === 'image/png')).toBe(true)

  // Clipboard HTML with inline handlers becomes text on the canvas.
  await page
    .locator('.excalidraw .interactive')
    .click({ position: { x: 400, y: 300 } })
  await page.evaluate(
    (html) => {
      const dt = new DataTransfer()
      dt.setData('text/html', html)
      dt.setData('text/plain', 'Hello world')
      const ev = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(ev, 'clipboardData', { value: dt })
      document.dispatchEvent(ev)
    },
    readFileSync(`${XSS}/clipboard.html`, 'utf8'),
  )
  await page.waitForTimeout(500)
  await expectNoActiveContent(page)
})

const IMPORTS = `${GEN}/malicious-import`

const REJECTED: [string, RegExp][] = [
  ['asset-workflow.page.json', /not a valid page/],
  ['asset-dotdot.page.json', /not a valid page/],
  ['asset-absolute.page.json', /not a valid page/],
  ['asset-windows.page.json', /not a valid page/],
  ['asset-git.page.json', /not a valid page/],
  ['asset-nul.page.json', /not a valid page/],
  ['asset-long.page.json', /not a valid page/],
  ['format-999.page.json', /newer version of the app/],
  ['deep-nesting.page.json', /nested too deeply/],
  ['huge-50mb.page.json', /too large/],
  ['zip-slip.zip', /unsafe file paths/],
  ['zip-bomb.zip', /compression bomb|more data than allowed/],
]

test('SEC-T07 malicious imports are rejected with a clear message', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await createWorkspace(page, 'Evil Imports')
  const pageCount = () =>
    page.evaluate(async () => (await window.__wb.db.pages.toArray()).length)
  const notice = page.locator('.notice.error')
  for (const [file, message] of REJECTED) {
    await page
      .getByLabel('Choose files to import')
      .setInputFiles(`${IMPORTS}/${file}`)
    await expect(notice, file).toContainText(message)
    await page.getByRole('button', { name: 'Dismiss message' }).click()
  }
  expect(await pageCount()).toBe(1) // nothing was written

  // Cleaned rather than rejected: unknown fields dropped; remote image and javascript: links removed.
  await page
    .getByLabel('Choose files to import')
    .setInputFiles(`${IMPORTS}/unknown-fields.page.json`)
  await expect(page.getByRole('tab', { name: 'Cleaned page' })).toBeVisible()
  const stored = await page.evaluate(async () =>
    (await window.__wb.db.pages.toArray()).find(
      (p) => p.title === 'Cleaned page',
    ),
  )
  expect(stored && 'evil' in stored).toBe(false)

  await page
    .getByLabel('Choose files to import')
    .setInputFiles(`${IMPORTS}/remote-image.excalidraw`)
  await expect(page.getByRole('tab', { name: 'remote-image' })).toBeVisible()
  await expect
    .poll(async () => (await sceneElements(page)).map((e) => e.type))
    .toEqual(['rectangle'])
  const links = await page.evaluate(() =>
    window.__wb
      .getCanvasApi()
      ?.getSceneElements()
      .map((e) => e.link),
  )
  expect(links).toEqual([null])

  // Still responsive.
  await page.getByRole('button', { name: '+ Add page' }).click()
  await expect(page.locator('.page-list li')).toHaveCount(4)
})
