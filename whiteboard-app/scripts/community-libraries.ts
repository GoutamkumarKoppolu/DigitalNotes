// Refresh the bundled community libraries (npm run libraries). Dev-time only: it downloads the
// reviewed allowlist from the pinned commit of excalidraw/excalidraw-libraries (MIT) and writes
// cleaned copies to public/libraries/, so the app itself only ever fetches from its own origin
// (spec §0.2 rule 2).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/** `source` (the library's path upstream) is the key: newer upstream entries have no id. */
interface Entry {
  source: string
  name: string
}
interface Meta {
  name: string
  description?: string
  authors?: { name: string }[]
  source: string
  preview: string
}
type El = Record<string, unknown> & { type?: string }
type Item = { id?: string; status?: string; name?: string; elements: El[] }

const cfg = JSON.parse(
  readFileSync('scripts/community-libraries.json', 'utf8'),
) as { repo: string; commit: string; libraries: Entry[] }
const RAW = `https://raw.githubusercontent.com/${cfg.repo}/${cfg.commit}/`
const OUT = 'public/libraries/'

async function get(path: string): Promise<Response> {
  const res = await fetch(RAW + path)
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
  return res
}

/** Keep drawable elements only: no images (their files are not shipped), links or custom data. */
function clean(elements: El[]): El[] {
  return elements
    .filter(
      (e) =>
        e.type !== 'image' && e.type !== 'embeddable' && e.type !== 'iframe',
    )
    .map((e) => {
      const copy = { ...e }
      delete copy.link
      delete copy.customData
      return copy
    })
}

/**
 * Accept both library formats (v1: `library: El[][]`, v2: `libraryItems`). Item ids get the
 * library's prefix, so two libraries never clash and the app can tell which ones are added.
 */
function itemsOf(
  lib: { library?: El[][]; libraryItems?: Item[] },
  prefix: string,
): Item[] {
  const raw: Item[] =
    lib.libraryItems ?? (lib.library ?? []).map((elements) => ({ elements }))
  return (
    raw
      .map((item, i) => ({
        id: `${prefix}${i}`,
        status: 'published',
        name:
          typeof item.name === 'string' ? item.name.slice(0, 200) : undefined,
        created: 0,
        elements: clean(Array.isArray(item.elements) ? item.elements : []),
      }))
      // A logo inside an otherwise generic library is still someone's trademark (D3).
      .filter(
        (item) =>
          item.elements.length > 0 && !/\blogo\b/i.test(item.name ?? ''),
      )
  )
}

const all = (await (await get('libraries.json')).json()) as Meta[]
const wanted = new Set(cfg.libraries.map((l) => l.source))
if (wanted.size !== cfg.libraries.length)
  throw new Error('duplicate source in allowlist')
const picked = all.filter((m) => wanted.has(m.source))
if (picked.length !== wanted.size)
  throw new Error(
    `allowlist and upstream disagree: ${picked.length} of ${wanted.size} found`,
  )
/** A file name from the upstream path, e.g. "jumpingrivers/r.excalidrawlib" → "jumpingrivers-r". */
const slug = (source: string) =>
  source
    .replace(/\.excalidrawlib$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const index = []
for (const meta of picked) {
  const id = slug(meta.source)
  const items = itemsOf(
    await (await get(`libraries/${meta.source}`)).json(),
    `c-${id}-`,
  )
  if (!items.length) {
    console.warn(`skipped (nothing drawable): ${meta.name}`)
    continue
  }
  const body = JSON.stringify({
    type: 'excalidrawlib',
    version: 2,
    source: 'https://libraries.excalidraw.com',
    libraryItems: items,
  })
  writeFileSync(`${OUT}${id}.excalidrawlib`, body)
  const ext = meta.preview
    .split('.')
    .pop()
    ?.toLowerCase()
    .replace('jpeg', 'jpg')
  if (!ext || !['png', 'jpg', 'webp'].includes(ext))
    throw new Error(`${meta.name}: unexpected preview ${meta.preview}`)
  const preview = `${id}.${ext}`
  writeFileSync(
    OUT + preview,
    Buffer.from(await (await get(`libraries/${meta.preview}`)).arrayBuffer()),
  )
  index.push({
    id,
    name: meta.name.trim(),
    // Web addresses are dropped: the app shows this as text and contacts no other site.
    description: (meta.description ?? '')
      .replace(
        /\(?\s*(as defined (in|by)|based on)?\s*https?:\/\/[^\s)]+?(?=[.,]?(\s|\)|$))\)?/gi,
        '',
      )
      .replace(/\s+/g, ' ')
      .replace(/ ([.,])/g, '$1')
      .trim()
      .slice(0, 300),
    authors: (meta.authors ?? []).map((a) => a.name),
    preview,
    items: items.length,
    bytes: body.length,
  })
  process.stdout.write('.')
}
if (new Set(index.map((l) => l.id)).size !== index.length)
  throw new Error('duplicate file name')
index.sort((a, b) => a.name.localeCompare(b.name))
writeFileSync(`${OUT}index.json`, JSON.stringify(index))
writeFileSync(`${OUT}LICENSE.txt`, await (await get('LICENSE')).text())
console.log(`\n${index.length} libraries written to ${OUT}`)
