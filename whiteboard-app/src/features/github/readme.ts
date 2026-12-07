import { APP_NAME } from '../../config'
import type { Page, Workspace } from '../../storage/db'

// F-GH-08. Deterministic: same pages ⇒ same bytes ⇒ no noise commits. No dates or counts of time.

const escapeMd = (s: string) => s.replace(/([\\`*_{}[\]()#+\-.!|<>])/g, '\\$1')

export function workspaceReadme(
  ws: Workspace,
  pages: Page[],
  withPreviews: Set<string>,
  openUrl?: string,
): string {
  const lines = [`# ${escapeMd(ws.name)}`, '']
  // A second way to view the boards: open them in the web app, straight from this repo.
  if (openUrl)
    lines.push(
      `**[Open in ${APP_NAME}](<${openUrl}>)**: view and edit these boards in your browser.`,
      '',
    )
  lines.push(
    `Boards saved with ${APP_NAME}. Each page lives in its own folder under \`pages/\`; images are in its \`assets/\`.`,
    '',
  )
  if (!pages.length) lines.push('_No pages yet._', '')
  for (const page of pages) {
    lines.push(`## [${escapeMd(page.title)}](pages/${page.slug}/page.json)`, '')
    if (withPreviews.has(page.id))
      lines.push(
        `![${escapeMd(page.title)}](pages/${page.slug}/preview.svg)`,
        '',
      )
  }
  return lines.join('\n')
}

/** Created only when the repo has no README; never modified afterwards (GH-15). */
export const rootReadme = (openUrl?: string) =>
  `# ${APP_NAME} notes\n\nThis repository stores boards made with ${APP_NAME}, under \`workspaces/\`.\nThe app only ever writes to \`workspaces/\` and \`.whiteboard/\`.\n` +
  (openUrl
    ? `\n**[Open these boards in ${APP_NAME}](<${openUrl}>)** to view them in your browser.\n`
    : '')
