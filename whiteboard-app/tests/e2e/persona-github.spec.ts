import type { BrowserContext, Locator, Page } from '@playwright/test'
import { connectViaGitHub, createWorkspace, waitForCanvas } from './helpers'
import { expect, MARKER, routeGitHub, test, type FakeGitHub } from './github'

// Persona scenarios that involve GitHub (P1-07 is in github.spec.ts): P2-06, P3-04…P3-07.

const dialog = (page: Page, name = 'Save to GitHub') =>
  page.getByRole('dialog', { name })
const writes = (github: FakeGitHub) =>
  github.requests.filter((r) => r.method !== 'GET')

async function openSync(page: Page) {
  await page
    .locator('.topbar')
    .getByRole('button', { name: 'Save to GitHub' })
    .click()
  await expect(dialog(page)).toBeVisible()
}

async function connectAndSync(
  page: Page,
  repo: string,
  { connected = false } = {},
) {
  await openSync(page)
  if (!connected) {
    await connectViaGitHub(
      page,
      dialog(page).getByRole('button', { name: 'Connect GitHub' }),
    )
  }
  await dialog(page)
    .getByRole('button', { name: `Use ${repo}` })
    .click()
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')
  await dialog(page).getByRole('button', { name: 'Done' }).click()
}

async function syncAgain(page: Page) {
  await openSync(page)
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')
  await dialog(page).getByRole('button', { name: 'Done' }).click()
}

async function addPage(page: Page, title: string) {
  const count = await page.locator('.page-list li').count()
  await page.getByRole('button', { name: 'Add page' }).click()
  await expect(page.locator('.page-list li')).toHaveCount(count + 1)
  const last = page.locator('.page-list li').last()
  await last.getByLabel(/Actions for/).click()
  await last.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('Page name').fill(title)
  await page.getByLabel('Page name').press('Enter')
  await expect(page.locator('.page-list')).toContainText(title)
}

async function writeNotes(page: Page, pageTitle: string, text: string) {
  await page
    .getByRole('navigation')
    .getByRole('button', { name: pageTitle, exact: true })
    .click()
  await waitForCanvas(page)
  await page.getByRole('tab', { name: 'Write' }).click()
  await page.getByLabel('Notes (Markdown)').fill(text)
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await page.waitForTimeout(600)
}

/**
 * Stand in for GitHub's repo-access page: the click leaves for github.com (the guard fixture
 * stops that navigation), the user ticks a repo there (`grant`) and saves, and GitHub sends
 * them back to the app's setup URL with an installation_id. Going back is done with page.goto
 * because WebKit under Playwright cannot follow an intercepted cross-site navigation.
 */
async function giveAccessOnGitHub(
  page: Page,
  button: Locator,
  grant: () => void,
) {
  await Promise.all([
    page.waitForRequest(
      (r) =>
        r.isNavigationRequest() && r.url().startsWith('https://github.com/'),
    ),
    button.click(),
  ])
  grant()
  await page.goto('/?installation_id=1&setup_action=update')
  await expect(page).not.toHaveURL(/installation_id/) // the app has started and tidied the URL
}

async function secondDevice(context: BrowserContext, github: FakeGitHub) {
  const tablet = await context.browser()?.newContext({
    serviceWorkers: 'block',
    baseURL: test.info().project.use.baseURL,
  })
  if (!tablet) throw new Error('no browser')
  await routeGitHub(tablet, github)
  return tablet
}

async function openFromGitHub(page: Page, repo: string, workspace: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open from GitHub' }).click()
  await dialog(page, 'Open from GitHub')
    .getByRole('button', { name: 'Connect GitHub' })
    .click()
  await expect(dialog(page, 'Open from GitHub')).toBeVisible()
  await dialog(page, 'Open from GitHub')
    .getByRole('button', { name: `Open ${repo}` })
    .click()
  await dialog(page, 'Open from GitHub')
    .getByRole('button', { name: `Open workspace ${workspace}` })
    .click()
  await waitForCanvas(page)
}

test('P2-06 / SEC-T13 a public repo needs an explicit "I understand"; cancel writes nothing', async ({
  page,
  github,
}) => {
  await github.addRepo('arjun/payments-design', {
    private: false,
    files: { 'README.md': '# Payments\n' },
  })
  github.grant(1, 'arjun/payments-design')
  await createWorkspace(page, 'Payments Platform Design')
  await openSync(page)
  await connectViaGitHub(
    page,
    dialog(page).getByRole('button', { name: 'Connect GitHub' }),
  )

  await dialog(page)
    .getByRole('button', { name: 'Use arjun/payments-design' })
    .click()
  await expect(dialog(page).getByRole('alert')).toContainText(
    'is public. Anyone can see these pages',
  )
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  expect(writes(github)).toEqual([])

  await dialog(page)
    .getByRole('button', { name: 'Use arjun/payments-design' })
    .click()
  await expect(
    dialog(page).getByRole('button', { name: 'Continue' }),
  ).toBeDisabled()
  await dialog(page).getByLabel('I understand').check()
  await dialog(page).getByRole('button', { name: 'Continue' }).click()
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')
  await dialog(page).getByRole('button', { name: 'Done' }).click()

  // Acknowledged once: the next sync goes straight to the preview.
  await page.getByLabel('Notes (Markdown)').fill('Idempotency keys')
  await page.waitForTimeout(800)
  await openSync(page)
  await expect(dialog(page).getByRole('button', { name: 'Push' })).toBeVisible()
  await expect(dialog(page).getByText('is public')).toHaveCount(0)
})

test('SEC-14 a linked repo that is later made public asks again before the next sync', async ({
  page,
  github,
}) => {
  await github.addRepo('arjun/notes', { files: { 'README.md': 'x' } })
  github.grant(1, 'arjun/notes')
  await createWorkspace(page, 'Payments Platform Design')
  await openSync(page)
  await connectViaGitHub(
    page,
    dialog(page).getByRole('button', { name: 'Connect GitHub' }),
  )
  await dialog(page).getByRole('button', { name: 'Use arjun/notes' }).click()
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')
  await dialog(page).getByRole('button', { name: 'Done' }).click()

  github.repos['arjun/notes'].private = false
  await page.getByLabel('Notes (Markdown)').fill('Idempotency keys')
  await page.waitForTimeout(800)
  const before = writes(github).length
  await openSync(page)
  await expect(dialog(page).getByRole('alert')).toContainText('is public')
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  expect(writes(github)).toHaveLength(before)
})

test('P3-04 two workspaces in one repo, each commit touches only its own folder', async ({
  page,
  github,
}) => {
  await github.addRepo('meera/courses', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'meera/courses')
  await createWorkspace(page, 'ML Course')
  await connectAndSync(page, 'meera/courses')
  await page.getByRole('button', { name: 'New workspace' }).click()
  await page.getByLabel('Name your workspace').fill('Cloud Course')
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
  await waitForCanvas(page)
  await connectAndSync(page, 'meera/courses', { connected: true })

  const trees = github.requests.filter(
    (r) => r.method === 'POST' && r.path.endsWith('/git/trees'),
  )
  const paths = (i: number) =>
    (trees[i].body as { tree: { path: string }[] }).tree.map((e) => e.path)
  expect(trees).toHaveLength(2)
  expect(
    paths(0)
      .filter((p) => p !== 'README.md')
      .every((p) => p.startsWith('workspaces/ml-course/')),
  ).toBe(true)
  expect(paths(1).every((p) => p.startsWith('workspaces/cloud-course/'))).toBe(
    true,
  )
})

test('P3-05 move a course to its own new, empty repo; nothing is deleted in the old one', async ({
  page,
  github,
}) => {
  await github.addRepo('meera/courses', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'meera/courses')
  await createWorkspace(page, 'Cloud Course')
  await connectAndSync(page, 'meera/courses')
  const oldFiles = Object.keys(github.readHead('meera/courses')).sort()

  await openSync(page)
  await expect(dialog(page).getByRole('status')).toContainText(
    'Already up to date',
  )
  await dialog(page)
    .getByRole('button', { name: 'Use a different repo' })
    .click()
  await dialog(page).getByRole('link', { name: 'Create new repo' }).click() // opens github.com/new in a tab
  expect(
    github.requests.filter(
      (r) => r.method === 'POST' && /\/repos$/.test(r.path),
    ),
  ).toEqual([])
  await github.addRepo('meera/cloud-notes') // created by Meera on GitHub, no commits
  github.grant(1, 'meera/cloud-notes') // the app is installed on all her repos
  // Coming back to the app's tab refreshes the list; the one new repo goes straight to the preview.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')

  expect(
    github.requests.some(
      (r) =>
        r.method === 'PUT' &&
        r.path.endsWith('/contents/.whiteboard/repo.json'),
    ),
  ).toBe(true)
  expect(Object.keys(github.readHead('meera/cloud-notes'))).toContain(
    'workspaces/cloud-course/workspace.json',
  )
  expect(Object.keys(github.readHead('meera/courses')).sort()).toEqual(oldFiles)
  const link = await page.evaluate(
    async () => (await window.__wb.db.links.toArray())[0],
  )
  expect(`${link.repoOwner}/${link.repoName}`).toBe('meera/cloud-notes')
})

test('P3-06 second device: open from GitHub shows the same content and can sync back', async ({
  page,
  context,
  github,
}) => {
  test.setTimeout(240_000) // two browsers; Firefox can take ~30 s just to close a context
  await github.addRepo('meera/courses', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'meera/courses')
  await createWorkspace(page, 'ML Course')
  await addPage(page, 'Gradient Descent')
  await writeNotes(page, 'Gradient Descent', 'Step size matters')
  await connectAndSync(page, 'meera/courses')

  const tabletContext = await secondDevice(context, github)
  const tablet = await tabletContext.newPage()
  await openFromGitHub(tablet, 'meera/courses', 'ML Course')
  await expect(tablet.locator('.page-list .page-open')).toHaveText([
    'Untitled',
    'Gradient Descent',
  ])
  const notes = await tablet.evaluate(async () =>
    (await window.__wb.db.pages.toArray()).map((p) => p.notesMarkdown).sort(),
  )
  expect(notes).toEqual(['', 'Step size matters'])
  expect(await tablet.evaluate(() => window.__wb.db.links.count())).toBe(1)

  // Nothing changed, so syncing back from the tablet is a no-op (deterministic files).
  await openSync(tablet)
  await expect(dialog(tablet).getByRole('status')).toContainText(
    'Already up to date',
  )
  await tabletContext.close()
})

test('README "Open in InkVault" link: name asked before the first save, link opens the workspace on another device', async ({
  page,
  context,
  github,
}) => {
  test.setTimeout(240_000) // two browsers
  await github.addRepo('meera/courses', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'meera/courses')

  // The name is optional: create straight away, name it when saving.
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await waitForCanvas(page)
  await openSync(page)
  await dialog(page).getByLabel('Name this workspace first?').fill('ML Course')
  await dialog(page).getByRole('button', { name: 'Continue' }).click()
  await connectViaGitHub(
    page,
    dialog(page).getByRole('button', { name: 'Connect GitHub' }),
  )
  await dialog(page).getByRole('button', { name: 'Use meera/courses' }).click()
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')

  const head = github.readHead('meera/courses')
  const text = (path: string) => new TextDecoder().decode(head[path])
  const readme = text('workspaces/ml-course/README.md') // folder named after the chosen name
  expect(readme).toContain('**[Open in InkVault](<')
  expect(text('README.md')).toContain('?repo=meera%2Fcourses') // repo-wide link
  const link = /\(<([^>]+)>\)/.exec(readme)?.[1] ?? ''
  const url = new URL(link)
  expect(url.searchParams.get('repo')).toBe('meera/courses')
  expect(url.searchParams.get('workspace')).toBe('ml-course')

  // Another device follows the link: sign in, and the workspace opens by itself.
  const tabletContext = await secondDevice(context, github)
  const tablet = await tabletContext.newPage()
  await tablet.goto(`/${url.search}`)
  const open = dialog(tablet, 'Open from GitHub')
  await expect(open).toContainText('meera/courses')
  await connectViaGitHub(
    tablet,
    open.getByRole('button', { name: 'Connect GitHub' }),
  )
  await expect(tablet.getByLabel('Workspace', { exact: true })).toHaveValue(
    await tablet.evaluate(
      async () => (await window.__wb.db.workspaces.toArray())[0]?.id ?? '',
    ),
  )
  expect(
    await tablet.evaluate(async () =>
      (await window.__wb.db.workspaces.toArray()).map((w) => w.name),
    ),
  ).toEqual(['ML Course'])
  expect(await tablet.evaluate(() => window.__wb.db.links.count())).toBe(1)
  expect(tablet.url()).not.toContain('repo=') // the link is not left in the address bar
  await tabletContext.close()
})

test('an "Open in InkVault" link to a repo the app cannot see explains how to give access', async ({
  page,
  github,
}) => {
  await github.addRepo('meera/private-notes', {
    files: { '.whiteboard/repo.json': MARKER },
  }) // not granted to the app
  await page.goto('/?repo=meera/private-notes&workspace=ml-course')
  const open = dialog(page, 'Open from GitHub')
  await Promise.all([
    page.waitForURL(/[?&]github=connected/, { waitUntil: 'commit' }),
    open.getByRole('button', { name: 'Connect GitHub' }).click(),
  ])
  await expect(open.getByRole('alert')).toContainText(
    "can't see meera/private-notes",
  )
  await expect(open.getByRole('button', { name: 'Try again' })).toBeVisible()
  expect(github.requests.filter((r) => r.method !== 'GET')).toHaveLength(0)

  // Giving access happens on GitHub in this same tab; GitHub then sends the user back.
  await giveAccessOnGitHub(
    page,
    open.getByRole('button', { name: 'Give InkVault access' }),
    () => github.grant(1, 'meera/private-notes'),
  )
  await expect(open).toContainText('That workspace is no longer in this repo') // the link survived the trip
  await expect(page).not.toHaveURL(/installation_id/)
})

test('giving access to a new repo on GitHub returns to the Save dialog with that repo ready to push', async ({
  page,
  github,
}) => {
  await github.addRepo('meera/courses', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'meera/courses')
  await createWorkspace(page, 'Cloud Course')
  await openSync(page)
  await connectViaGitHub(
    page,
    dialog(page).getByRole('button', { name: 'Connect GitHub' }),
  )
  await expect(
    dialog(page).getByRole('button', { name: 'Use meera/courses' }),
  ).toBeVisible()

  await github.addRepo('meera/cloud-notes') // created on GitHub; the app sees only chosen repos
  await giveAccessOnGitHub(
    page,
    dialog(page).getByRole('button', { name: 'Give InkVault access' }),
    () => github.grant(1, 'meera/cloud-notes'),
  )
  await expect(dialog(page)).toContainText('meera/cloud-notes') // the new repo, picked for you
  await dialog(page).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('Synced ✓')
  expect(Object.keys(github.readHead('meera/cloud-notes'))).toContain(
    '.whiteboard/repo.json',
  )
  await expect(page).not.toHaveURL(/installation_id/)
})

test('P3-07 conflicting edits: only the shared page conflicts; "Keep both" loses nothing', async ({
  page,
  context,
  github,
}) => {
  test.setTimeout(240_000) // two browsers; Firefox can take ~30 s just to close a context
  await github.addRepo('meera/courses', {
    files: { '.whiteboard/repo.json': MARKER },
  })
  github.grant(1, 'meera/courses')
  await createWorkspace(page, 'ML Course')
  await addPage(page, 'Gradient Descent')
  await addPage(page, 'Loss Functions')
  await connectAndSync(page, 'meera/courses')

  const tabletContext = await secondDevice(context, github)
  const tablet = await tabletContext.newPage()
  await openFromGitHub(tablet, 'meera/courses', 'ML Course')

  await writeNotes(page, 'Gradient Descent', 'laptop: momentum')
  await syncAgain(page)

  await writeNotes(tablet, 'Gradient Descent', 'tablet: learning rate')
  await writeNotes(tablet, 'Loss Functions', 'tablet: cross-entropy')
  await openSync(tablet)
  const conflicts = dialog(tablet).getByRole('list', {
    name: 'Pages changed on both sides',
  })
  await expect(conflicts.getByRole('listitem')).toHaveCount(1)
  await expect(conflicts).toContainText('Gradient Descent')
  await expect(conflicts.getByLabel('Keep both')).toBeChecked()
  await dialog(tablet).getByRole('button', { name: 'Continue' }).click()
  await dialog(tablet).getByRole('button', { name: 'Push' }).click()
  await expect(dialog(tablet).getByRole('status')).toContainText('Synced ✓')

  const pages = await tablet.evaluate(async () =>
    (await window.__wb.db.pages.toArray())
      .map((p) => [p.title, p.notesMarkdown] as const)
      .sort((a, b) => a[0].localeCompare(b[0])),
  )
  expect(pages).toEqual([
    ['Gradient Descent', 'tablet: learning rate'],
    ['Gradient Descent (from GitHub)', 'laptop: momentum'],
    ['Loss Functions', 'tablet: cross-entropy'],
    ['Untitled', ''],
  ])
  await tabletContext.close()
})
