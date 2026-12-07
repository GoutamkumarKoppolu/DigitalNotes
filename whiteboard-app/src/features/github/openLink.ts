// "Open in InkVault" links in synced repos' READMEs: <origin>/?repo=owner/name&workspace=slug.
// The query string is untrusted input, so it is checked strictly before anything uses it.

export interface OpenTarget {
  owner: string
  name: string
  workspace?: string
}

// GitHub's own rules: owner 1–39 of [A-Za-z0-9-], not starting with '-'; repo [A-Za-z0-9._-].
const OWNER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/
const REPO = /^[A-Za-z0-9._-]{1,100}$/
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/ // what slugify() produces (spec §9.3)

export function parseOpenLink(search: string): OpenTarget | null {
  const params = new URLSearchParams(search)
  const repo = params.get('repo')
  if (!repo) return null
  const [owner, name, ...rest] = repo.split('/')
  if (
    rest.length ||
    !OWNER.test(owner ?? '') ||
    !REPO.test(name ?? '') ||
    name === '.' ||
    name === '..'
  )
    return null
  const workspace = params.get('workspace') ?? undefined
  if (
    workspace !== undefined &&
    (workspace.length > 60 || !SLUG.test(workspace))
  )
    return null
  return { owner, name, ...(workspace ? { workspace } : {}) }
}

export function openLink(
  origin: string,
  owner: string,
  name: string,
  workspace?: string,
): string {
  const url = new URL('/', origin)
  url.searchParams.set('repo', `${owner}/${name}`)
  if (workspace) url.searchParams.set('workspace', workspace)
  return url.toString()
}
