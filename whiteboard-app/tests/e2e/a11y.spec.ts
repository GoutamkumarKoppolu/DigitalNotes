import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { createWorkspace } from './helpers'

// NF-03: no serious or critical axe violations in our UI, light and dark.
// The Excalidraw canvas UI is third-party and excluded; its own a11y is tracked upstream.

async function audit(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page })
    .exclude('.excalidraw')
    .analyze()
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
  expect(serious, label).toEqual([])
}

for (const theme of ['light', 'dark'] as const) {
  test(`NF-03 accessibility (${theme})`, async ({ page }) => {
    test.setTimeout(120_000) // four full-page axe audits
    await page.emulateMedia({ colorScheme: theme })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'InkVault' })).toBeVisible()
    await audit(page, 'welcome')

    await createWorkspace(page, 'Placement Prep')
    await page
      .getByLabel('Notes (Markdown)')
      .fill('# Heaps\n\n- [ ] revise\n\n```python\nx = 1\n```\n')
    await page.getByRole('tab', { name: 'Preview' }).click()
    await audit(page, 'main layout')

    await page.getByRole('button', { name: 'Keyboard shortcuts' }).click()
    await audit(page, 'shortcuts dialog')
    await page.keyboard.press('Escape')

    // Signed out, the top bar shows Connect GitHub; the shortcut still opens the Save dialog.
    await page.keyboard.press('ControlOrMeta+Shift+S')
    await audit(page, 'save to GitHub dialog')
  })
}
