// SEC-T10 / SEC-11: list every external host mentioned in the built site and fail on any that
// is not explicitly allowed. Runtime enforcement is the CSP (connect-src, frame-src, font-src)
// plus the E2E network audit; this catches new hosts the moment a dependency adds one.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Hosts the app may contact (spec §0.2 rule 2) or link to.
const APP_HOSTS = ['api.github.com', 'github.com']

// Inert strings inside third-party code that the app never contacts: help links, embed
// allowlists, SVG/XML namespaces and library docs. Blocked at runtime by the CSP regardless.
const THIRD_PARTY_INERT = new Set(
  Object.keys(
    JSON.parse(
      readFileSync('scripts/scan-dist-allowlist.json', 'utf8'),
    ) as Record<string, string>,
  ),
)

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : [p]
  })

const hosts = new Map<string, Set<string>>()
for (const file of files('dist').filter((f) =>
  /\.(js|css|html|svg|webmanifest|json)$/.test(f),
)) {
  for (const m of readFileSync(file, 'utf8').matchAll(
    /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi,
  )) {
    const host = m[1].toLowerCase()
    if (!hosts.has(host)) hosts.set(host, new Set())
    hosts.get(host)?.add(file.split('\\').join('/'))
  }
}

const unexpected = [...hosts.keys()]
  .filter((h) => !APP_HOSTS.includes(h) && !THIRD_PARTY_INERT.has(h))
  .sort()
if (process.argv.includes('--list'))
  console.log(JSON.stringify([...hosts.keys()].sort(), null, 2))
if (unexpected.length) {
  console.error('scan-dist: hosts not on the allowlist:')
  for (const h of unexpected)
    console.error(`  ${h}  (${[...(hosts.get(h) ?? [])].join(', ')})`)
  console.error(
    'If the app must contact one of them, that needs a spec change (spec §0.2 rule 2).',
  )
  process.exit(1)
}
console.log(`scan-dist: OK (${hosts.size} hosts mentioned, all allowed)`)
