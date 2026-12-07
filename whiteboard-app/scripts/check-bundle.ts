// NF-02: initial JS ≤ 1.5 MB gzip; Mermaid, OCR (Tesseract) and ELK stay in lazy chunks.
// SEC-T04: a sentinel secret present in the build environment must not appear in dist/.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const BUDGET = 1.5 * 1024 * 1024
const LAZY_ONLY =
  /mermaid|flowDiagram|sequenceDiagram|classDiagram|tesseract|elk/i
const SENTINEL = 'TEST_SECRET_DO_NOT_SHIP'

const html = readFileSync('dist/index.html', 'utf8')
const initial = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map(
  (m) => m[1],
)
let total = 0
const failures: string[] = []
for (const file of initial) {
  total += gzipSync(readFileSync(join('dist', file))).length
  if (LAZY_ONLY.test(file))
    failures.push(`${file} must be lazy-loaded, not part of the initial load`)
}
if (total > BUDGET)
  failures.push(
    `initial JS is ${(total / 1024).toFixed(0)} KB gzip, over the ${BUDGET / 1024} KB budget`,
  )

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
if (process.env.GITHUB_APP_CLIENT_SECRET === SENTINEL)
  for (const f of files('dist'))
    if (readFileSync(f).includes(SENTINEL))
      failures.push(`${f} contains the client secret`)

if (failures.length) {
  failures.forEach((f) => console.error(`check-bundle: ${f}`))
  process.exit(1)
}
console.log(
  `check-bundle: OK (initial JS ${(total / 1024).toFixed(0)} KB gzip in ${initial.length} files)`,
)
