// SEC-T16 / SEC-17: every GitHub Action is pinned to a full commit SHA, and the GitHub App
// permission manifest (SEC-T01) asks for exactly Contents RW + Metadata R.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const failures: string[] = []

const workflows = '../.github/workflows'
for (const file of readdirSync(workflows).filter((f) => /\.ya?ml$/.test(f))) {
  readFileSync(join(workflows, file), 'utf8')
    .split('\n')
    .forEach((line, i) => {
      const m = /^\s*-?\s*uses:\s*([^\s#]+)/.exec(line)
      if (m && !/@[0-9a-f]{40}$/.test(m[1]))
        failures.push(
          `${file}:${i + 1} action not pinned to a commit SHA: ${m[1]}`,
        )
    })
}

const manifest = JSON.parse(
  readFileSync('docs/github-app-permissions.json', 'utf8'),
) as {
  default_permissions: Record<string, string>
  organization_permissions: Record<string, string>
  account_permissions: Record<string, string>
  hook_attributes: { active: boolean }
}
const perms = JSON.stringify(manifest.default_permissions)
if (perms !== JSON.stringify({ contents: 'write', metadata: 'read' }))
  failures.push(
    `GitHub App permissions must be exactly contents:write + metadata:read, got ${perms}`,
  )
if (
  Object.keys(manifest.organization_permissions).length ||
  Object.keys(manifest.account_permissions).length
)
  failures.push(
    'GitHub App must not request organization or account permissions',
  )
if (manifest.hook_attributes.active)
  failures.push('GitHub App webhook must be off')

if (failures.length) {
  failures.forEach((f) => console.error(`check-ci: ${f}`))
  process.exit(1)
}
console.log(
  'check-ci: OK (actions pinned by SHA; GitHub App permissions minimal)',
)
