// GH-16 / SEC-T02: every GitHub call must match this allowlist (03-TEST-SCENARIOS §6).
// Also fails on any tree path the path guard would reject, any other branch, any DELETE.

import { assertWritablePath } from '../../../src/security/pathGuard'

type Req = { method: string; path: string; body?: unknown }

const R = '/repos/[^/]+/[^/]+'
const RULES: [string, RegExp][] = [
  ['GET', /^\/user\/installations(\?.*)?$/],
  ['GET', /^\/user\/installations\/\d+\/repositories(\?.*)?$/],
  ['GET', new RegExp(`^${R}$`)],
  ['GET', new RegExp(`^${R}/contents/$`)],
  ['GET', new RegExp(`^${R}/contents/\\.whiteboard/repo\\.json$`)],
  ['PUT', new RegExp(`^${R}/contents/\\.whiteboard/repo\\.json$`)],
  ['GET', new RegExp(`^${R}/git/ref/heads/(?<branch>[^?]+)$`)],
  ['GET', new RegExp(`^${R}/git/trees/[0-9a-f~A-Za-z._-]+(\\?recursive=1)?$`)],
  ['GET', new RegExp(`^${R}/git/blobs/[0-9a-f]{40}$`)],
  ['GET', new RegExp(`^${R}/commits\\?path=workspaces%2F`)],
  ['POST', new RegExp(`^${R}/git/blobs$`)],
  ['POST', new RegExp(`^${R}/git/trees$`)],
  ['POST', new RegExp(`^${R}/git/commits$`)],
  ['PATCH', new RegExp(`^${R}/git/refs/heads/(?<branch>[^?]+)$`)],
]

export function auditRequests(
  requests: Req[],
  opts: { branch: string; workspaceSlugs: string[] },
): string[] {
  const problems: string[] = []
  for (const r of requests) {
    const path = decodeURIComponent(r.path)
    const rule = RULES.find(([m, re]) => m === r.method && re.test(r.path))
    if (!rule) {
      problems.push(`not allowed: ${r.method} ${r.path}`)
      continue
    }
    const branch = rule[1].exec(r.path)?.groups?.branch
    if (branch && decodeURIComponent(branch) !== opts.branch)
      problems.push(`other branch: ${r.method} ${path}`)
    if (
      r.method === 'PATCH' &&
      (r.body as { force?: unknown } | undefined)?.force !== false
    )
      problems.push(`force must be false: ${path}`)
    if (r.method === 'POST' && /\/git\/trees$/.test(r.path)) {
      for (const e of (r.body as { tree: { path: string }[] }).tree) {
        const ok = opts.workspaceSlugs.some((slug) => {
          try {
            assertWritablePath(e.path, slug, false)
            return true
          } catch {
            return false
          }
        })
        if (!ok) problems.push(`tree path not allowed: ${e.path}`)
      }
    }
  }
  return problems
}
