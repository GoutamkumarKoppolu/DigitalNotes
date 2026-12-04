// Spec §10.7 / SEC-03: the only repo paths the app may ever write. Every path in a sync goes
// through assertWritablePath; one failure aborts the whole sync.

export class PathGuardError extends Error {}

const MAX_PATH = 255

export function assertWritablePath(
  path: string,
  workspaceSlug: string,
  repoHasReadme: boolean,
): void {
  const reject = (why: string): never => {
    throw new PathGuardError(
      `Refusing to write "${String(path).slice(0, 80)}": ${why}`,
    )
  }
  if (typeof path !== 'string' || path.length === 0) reject('empty path')
  if (path.length > MAX_PATH) reject('path too long')
  if ([...path].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
    reject('control characters')
  if (path.includes('\\')) reject('backslash')
  if (path.startsWith('/') || /^[a-z]:/i.test(path)) reject('absolute path')
  const segments = path.split('/')
  if (segments.some((s) => s === '')) reject('empty segment')
  if (segments.some((s) => s === '.' || s === '..')) reject('relative segment')
  if (segments.some((s) => s.toLowerCase().startsWith('.git')))
    reject('.git path')

  if (path === '.whiteboard/repo.json') return
  if (path === 'README.md')
    return repoHasReadme
      ? reject('the repo README is never modified')
      : undefined
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(workspaceSlug))
    reject('invalid workspace slug')
  if (
    segments[0] === 'workspaces' &&
    segments[1] === workspaceSlug &&
    segments.length > 2
  )
    return
  reject('outside this workspace')
}
