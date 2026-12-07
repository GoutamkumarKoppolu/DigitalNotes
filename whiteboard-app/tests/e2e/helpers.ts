import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { Locator, Page } from '@playwright/test'
import type { TestHooks } from '../../src/testHooks'
import { expect } from './fixtures'

export const GEN = 'tests/fixtures/generated'

declare global {
  interface Window {
    __wb: TestHooks
  }
}

export async function createWorkspace(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Name your workspace').fill(name)
  await page.getByRole('button', { name: 'Create' }).click()
  await waitForCanvas(page)
}

export async function waitForCanvas(page: Page) {
  await expect(
    page
      .getByRole('tablist', { name: 'Open pages' })
      .getByRole('tab', { selected: true }),
  ).toBeVisible({ timeout: 30_000 }) // Excalidraw is a large download in a fresh, cache-less browser
  await page.waitForFunction(() => !!window.__wb?.getCanvasApi())
  await page.locator('.excalidraw canvas').first().waitFor()
  // Let font downloads finish so a following reload doesn't abort them (Firefox logs that).
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
}

/**
 * Click "Connect GitHub" and wait until the (mock) login round trip has landed back in the app.
 * WebKit keeps the old page alive for a moment, so waiting for the canvas alone can read the
 * page that is about to go away.
 */
export async function connectViaGitHub(page: Page, button: Locator) {
  await Promise.all([
    page.waitForURL(/[?&]github=connected/, { waitUntil: 'commit' }),
    button.click(),
  ])
  await waitForCanvas(page)
}

/** Scene elements, trimmed to the fields tests compare. */
export const sceneElements = (page: Page) =>
  page.evaluate(() =>
    (window.__wb.getCanvasApi()?.getSceneElements() ?? []).map((e) => ({
      id: e.id,
      type: e.type,
      x: Math.round(e.x),
      y: Math.round(e.y),
      width: Math.round(e.width),
      height: Math.round(e.height),
      // Labels inside shapes wrap onto several lines; compare the unwrapped originalText.
      text: ('originalText' in e
        ? e.originalText
        : 'text' in e
          ? e.text
          : undefined) as string | undefined,
      fileId: 'fileId' in e ? e.fileId : undefined,
      groupIds: e.groupIds,
      locked: e.locked,
      frameId: e.frameId,
      startBinding:
        'startBinding' in e ? (e.startBinding?.elementId ?? null) : undefined,
      endBinding:
        'endBinding' in e ? (e.endBinding?.elementId ?? null) : undefined,
      points:
        'points' in e
          ? e.points.map(([x, y]) => [Math.round(x), Math.round(y)])
          : undefined,
      pressures: 'pressures' in e ? [...e.pressures] : undefined,
    })),
  )

const fileArgs = (path: string, mime: string) => ({
  b64: readFileSync(path).toString('base64'),
  mime,
  name: basename(path),
})

/** Synthetic paste with a file (works the same way in Chromium, Firefox and WebKit). */
export async function pasteFile(page: Page, path: string, mime: string) {
  await page.evaluate(
    ({ b64, mime, name }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const dt = new DataTransfer()
      dt.items.add(new File([bytes], name, { type: mime }))
      const ev = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(ev, 'clipboardData', { value: dt })
      document.dispatchEvent(ev)
    },
    fileArgs(path, mime),
  )
}

export async function dropFile(
  page: Page,
  selector: string,
  path: string,
  mime: string,
) {
  await page.evaluate(
    ({ b64, mime, name, selector }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const dt = new DataTransfer()
      dt.items.add(new File([bytes], name, { type: mime }))
      const target = document.querySelector(selector)
      if (!target) throw new Error(`no ${selector}`)
      for (const type of ['dragenter', 'dragover', 'drop']) {
        const ev = new Event(type, { bubbles: true, cancelable: true })
        Object.defineProperty(ev, 'dataTransfer', { value: dt })
        target.dispatchEvent(ev)
      }
    },
    { ...fileArgs(path, mime), selector },
  )
}

/** Draw a shape with Excalidraw's own tool shortcut and a mouse drag on the canvas. */
export async function drawShape(
  page: Page,
  key: 'r' | 'o' | 'd',
  x: number,
  y: number,
  w = 120,
  h = 80,
) {
  await page.locator('.excalidraw .interactive').waitFor() // may be remounting after a page switch
  const box = await page.locator('.excalidraw .interactive').boundingBox()
  if (!box) throw new Error('canvas not visible')
  await page
    .locator('.excalidraw .interactive')
    .click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Escape')
  await page.keyboard.press(key)
  await page.mouse.move(box.x + x, box.y + y)
  await page.mouse.down()
  await page.mouse.move(box.x + x + w / 2, box.y + y + h / 2, { steps: 4 })
  await page.mouse.move(box.x + x + w, box.y + y + h, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
}

/** Wait until the debounced autosave has written the current state. */
export async function waitForSave(page: Page) {
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await page.waitForTimeout(600)
}

export const pageRecord = (page: Page, title: string) =>
  page.evaluate(async (title) => {
    const pages = await window.__wb.db.pages.toArray()
    return pages.find((p) => p.title === title) ?? null
  }, title)
