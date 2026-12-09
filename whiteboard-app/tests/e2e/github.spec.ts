import type { Page } from '@playwright/test'
import {
  connectViaGitHub,
  createWorkspace,
  GEN,
  pasteFile,
  sceneElements,
  waitForSave,
} from './helpers'
import { expect, MARKER, test, TEST_TOKEN } from './github'

// GitHub integration scenarios against the fake (03-TEST-SCENARIOS §6).

const dialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Save to GitHub' })

async function openSync(page: Page) {
  await page
    .locator('.topbar')
    .getByRole('button', { name: 'Save to GitHub' })
    .click()
  await expect(dialog(page)).toBeVisible()
}

/** Not connected yet → top bar's Connect → (mock login round trip) → the Save dialog opens. */
async function connectGitHub(page: Page) {
  await connectViaGitHub(
    page,
    page
      .locator('.topbar')
      .getByRole('button', { name: 'Connect GitHub', exact: true }),
  )
  await expect(dialog(page)).toBeVisible()
}

test('GH-01 / SEC-T05 connect: the token lives in memory only', async ({
  page,
  github,
}) => {
  await github.addRepo('priya/notes', { files: { 'README.md': '# notes\n' } })
  github.grant(1, 'priya/notes')
  await createWorkspace(page, 'Placement Prep')
  await connectGitHub(page)
  await expect(
    dialog(page).getByRole('list', { name: 'Your repos' }),
  ).toContainText('priya/notes')
  expect(github.authCalls).toEqual(['login', 'refresh'])
  const leaked = await page.evaluate(async (token) => {
    const idb = JSON.stringify(await window.__wb.db.settings.toArray())
    const all = [
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
      document.cookie,
      idb,
      location.href,
    ]
    return all.some((s) => s.includes(token))
  }, TEST_TOKEN)
  expect(leaked).toBe(false)
})

test('GH-02 / GH-03 the picker lists only granted repos, with privacy and safety status', async ({
  page,
  github,
}) => {
  await github.addRepo('priya/notes', { files: { 'README.md': 'x' } })
  await github.addRepo('priya/project', {
    files: { 'src/index.ts': '', 'package.json': '{}' },
  })
  await github.addRepo('priya/fresh-public', {
    private: false,
    files: { 'README.md': 'x', LICENSE: 'MIT' },
  })
  await github.addRepo('priya/hidden', { files: { 'README.md': 'x' } }) // not granted
  for (const r of ['priya/notes', 'priya/project', 'priya/fresh-public'])
    github.grant(1, r)
  await createWorkspace(page, 'Placement Prep')
  await connectGitHub(page)
  const list = dialog(page).getByRole('list', { name: 'Your repos' })
  await expect(list.getByRole('listitem')).toHaveCount(3)
  await expect(list).not.toContainText('priya/hidden')
  const row = (name: string) =>
    list.getByRole('listitem').filter({ hasText: name })
  await expect(row('priya/notes')).toContainText('Private')
  await expect(row('priya/notes')).toContainText('Fresh repo ✅')
  await expect(row('priya/fresh-public')).toContainText('Public')
  await expect(row('priya/project')).toContainText('Has other files ❌')
  await expect(
    row('priya/project').getByRole('button', { name: 'Use priya/project' }),
  ).toBeDisabled()
})

test('GH-04 "Create new repo" opens the GitHub new-repo form (filled in, private) in a new tab and never creates repos itself', async ({
  page,
  context,
  github,
}) => {
  github.grant(1, 'nobody/none')
  await github.addRepo('nobody/none', { files: { 'README.md': 'x' } })
  await createWorkspace(page, 'Cloud Course')
  await connectGitHub(page)
  const [opened] = await Promise.all([
    context.waitForEvent('request', (r) =>
      r.url().startsWith('https://github.com/'),
    ),
    dialog(page).getByRole('link', { name: 'Create new repo' }).click(),
  ])
  const url = new URL(opened.url())
  expect(url.origin + url.pathname).toBe('https://github.com/new')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    name: 'inkvault-boards',
    visibility: 'private',
    owner: '@me',
  })
  expect(opened.isNavigationRequest()).toBe(true) // the user's new tab, not an app request
  expect(
    github.requests.filter(
      (r) => r.method === 'POST' && /\/(user|orgs\/[^/]+)\/repos/.test(r.path),
    ),
  ).toEqual([])

  // The guide says what to do next, and ticks off steps as the user goes.
  const newRepo = dialog(page).getByRole('region', {
    name: 'Create a new repo',
  })
  await expect(newRepo.locator('li.done')).toHaveCount(1)
  await expect(dialog(page).getByRole('status')).toContainText(
    'come back to this tab',
  )
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))) // back from GitHub's tab
  await expect(newRepo.locator('li.done')).toHaveCount(2)
  await expect(dialog(page).getByRole('status')).toContainText(
    'Now click Give InkVault access',
  )
})

test('GH-05 / GH-07 / P1-07 preview, push one commit, then "already up to date"', async ({
  page,
  github,
}) => {
  await github.addRepo('priya/notes', {
    files: { 'README.md': '# My notes\n' },
  })
  github.grant(1, 'priya/notes')
  await createWorkspace(page, 'Placement Prep')
  await connectGitHub(page)
  await dialog(page).getByRole('button', { name: 'Use priya/notes' }).click()
  const counts = dialog(page).locator('.sync-counts')
  await expect(counts).toContainText('added')
  const added = Number(
    /(\d+) added/.exec((await counts.textContent()) ?? '')?.[1],
  )
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')
  await expect(
    dialog(page).getByRole('link', { name: 'View the commit' }),
  ).toHaveAttribute('href', /github\.com\/priya\/notes\/commit\/[0-9a-f]{40}/)

  const head = github.readHead('priya/notes')
  expect(Object.keys(head).length - 1).toBe(added) // everything added except the existing README
  expect(new TextDecoder().decode(head['README.md'])).toBe('# My notes\n')
  expect(
    Object.keys(head).every(
      (p) =>
        p === 'README.md' ||
        p === '.whiteboard/repo.json' ||
        p.startsWith('workspaces/placement-prep/'),
    ),
  ).toBe(true)
  expect(
    github.requests.filter(
      (r) => r.method === 'POST' && r.path.endsWith('/git/commits'),
    ),
  ).toHaveLength(1)

  await dialog(page).getByRole('button', { name: 'Done' }).click()
  const writesBefore = github.requests.filter((r) => r.method !== 'GET').length
  await openSync(page)
  await expect(dialog(page).getByRole('status')).toContainText(
    'Already up to date',
  )
  expect(github.requests.filter((r) => r.method !== 'GET').length).toBe(
    writesBefore,
  )
})

test('SEC-T17 a token in the notes is flagged in the preview; the user can cancel or continue', async ({
  page,
  github,
}) => {
  await github.addRepo('priya/notes', { files: { 'README.md': 'x' } })
  github.grant(1, 'priya/notes')
  await createWorkspace(page, 'Placement Prep')
  await page
    .getByLabel('Notes (Markdown)')
    .fill('deploy key ghp_' + 'a'.repeat(36))
  await waitForSave(page)
  await connectGitHub(page)
  await dialog(page).getByRole('button', { name: 'Use priya/notes' }).click()
  const flagged = dialog(page).getByRole('list', {
    name: 'Pages that may contain secrets',
  })
  await expect(flagged.getByRole('listitem')).toHaveCount(1)
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  expect(github.requests.filter((r) => r.method !== 'GET')).toHaveLength(0)

  await openSync(page) // nothing was linked, so the picker comes back
  await dialog(page).getByRole('button', { name: 'Use priya/notes' }).click()
  await expect(flagged).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')
})

test('GH-12 size limits: a 60 MB image is blocked before anything is stored or uploaded', async ({
  page,
  github,
}) => {
  await createWorkspace(page, 'Placement Prep')
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.items.add(
      new File([new Uint8Array(60 * 1024 * 1024)], 'huge-60mb.png', {
        type: 'image/png',
      }),
    )
    const ev = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(ev, 'clipboardData', { value: dt })
    document.dispatchEvent(ev)
  })
  await expect(page.locator('.notice.error')).toContainText('larger than 50 MB')
  expect(await page.evaluate(() => window.__wb.db.assets.count())).toBe(0)
  expect(github.requests).toEqual([])
})

test('GH-12 an image still over 5 MB after compression gets a warning', async ({
  page,
}) => {
  await createWorkspace(page, 'Placement Prep')
  await pasteFile(page, `${GEN}/noise-big.png`, 'image/png')
  await expect(page.locator('.notice')).toContainText(
    /MB\. Large images make syncing slower/,
    { timeout: 60_000 },
  )
  await expect
    .poll(
      async () =>
        (await sceneElements(page)).filter((e) => e.type === 'image').length,
    )
    .toBe(1)
})

test('GH-13 / SEC-T14 disconnect: logout called with the in-memory token, link to uninstall shown', async ({
  page,
  github,
}) => {
  await github.addRepo('priya/notes', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'priya/notes')
  await createWorkspace(page, 'Placement Prep')
  await connectGitHub(page)
  await dialog(page).getByRole('button', { name: 'Disconnect GitHub' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Disconnected')
  await expect(
    dialog(page).getByRole('link', { name: 'uninstall it on GitHub' }),
  ).toHaveAttribute('href', 'https://github.com/settings/installations')
  expect(github.authCalls.at(-1)).toBe(`logout {"accessToken":"${TEST_TOKEN}"}`)
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  // Disconnected: the top bar offers only Connect.
  const topbar = page.locator('.topbar')
  await expect(
    topbar.getByRole('button', { name: 'Connect GitHub', exact: true }),
  ).toBeVisible()
  await expect(
    topbar.getByRole('button', { name: 'Save to GitHub' }),
  ).toHaveCount(0)
  await expect(
    topbar.getByRole('button', { name: 'Disconnect GitHub' }),
  ).toHaveCount(0)
})

test('GH-13b the top bar shows Connect, then Save and Disconnect; Disconnect asks first', async ({
  page,
  github,
}) => {
  await github.addRepo('priya/notes', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'priya/notes')
  await createWorkspace(page, 'Placement Prep')
  const topbar = page.locator('.topbar')
  await expect(
    topbar.getByRole('button', { name: 'Save to GitHub' }),
  ).toHaveCount(0)
  await connectGitHub(page)
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  await expect(
    topbar.getByRole('button', { name: 'Connect GitHub', exact: true }),
  ).toHaveCount(0)
  await expect(
    topbar.getByRole('button', { name: 'Save to GitHub' }),
  ).toBeVisible()
  await page.reload() // the connected state is remembered, not only kept in memory
  await expect(
    topbar.getByRole('button', { name: 'Save to GitHub' }),
  ).toBeVisible()

  const ask = page.getByRole('dialog', { name: 'Disconnect GitHub' })
  const loggedOut = () => github.authCalls.some((c) => c.startsWith('logout'))
  await topbar.getByRole('button', { name: 'Disconnect GitHub' }).click()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(
    topbar.getByRole('button', { name: 'Save to GitHub' }),
  ).toBeVisible()
  expect(loggedOut()).toBe(false)

  await topbar.getByRole('button', { name: 'Disconnect GitHub' }).click()
  await ask.getByRole('button', { name: 'Disconnect', exact: true }).click()
  await expect(ask.getByRole('status')).toContainText('Disconnected')
  await expect(
    ask.getByRole('link', { name: 'uninstall it on GitHub' }),
  ).toHaveAttribute('href', 'https://github.com/settings/installations')
  expect(loggedOut()).toBe(true)
  await ask.getByRole('button', { name: 'Close' }).click()
  await expect(
    topbar.getByRole('button', { name: 'Connect GitHub', exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(
    topbar.getByRole('button', { name: 'Connect GitHub', exact: true }),
  ).toBeVisible()
})
