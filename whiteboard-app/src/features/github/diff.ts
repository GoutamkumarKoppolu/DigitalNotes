// F-GH-13: what changed between two versions of a page, element by element.

type El = {
  id: string
  x: number
  y: number
  isDeleted?: boolean
  [key: string]: unknown
}

// Bookkeeping fields that change without the drawing changing.
const IGNORED = new Set([
  'version',
  'versionNonce',
  'updated',
  'seed',
  'index',
  'x',
  'y',
])

// Excalidraw writes null, a missing field and [] interchangeably for 'none'.
const norm = (v: unknown) =>
  v === undefined || v === null || (Array.isArray(v) && v.length === 0)
    ? null
    : v

export interface PageDiff {
  added: string[]
  removed: string[]
  moved: string[] // only the position changed
  edited: string[] // anything else changed (text, style, size, …)
}

export function diffElements(
  before: readonly El[],
  after: readonly El[],
): PageDiff {
  const live = (els: readonly El[]) =>
    new Map(els.filter((e) => !e.isDeleted).map((e) => [e.id, e]))
  const a = live(before)
  const b = live(after)
  const diff: PageDiff = { added: [], removed: [], moved: [], edited: [] }
  for (const id of b.keys()) if (!a.has(id)) diff.added.push(id)
  for (const id of a.keys()) if (!b.has(id)) diff.removed.push(id)
  for (const [id, next] of b) {
    const prev = a.get(id)
    if (!prev) continue
    const keys = new Set(
      [...Object.keys(prev), ...Object.keys(next)].filter(
        (k) => !IGNORED.has(k),
      ),
    )
    const edited = [...keys].some(
      (k) => JSON.stringify(norm(prev[k])) !== JSON.stringify(norm(next[k])),
    )
    if (edited) diff.edited.push(id)
    else if (prev.x !== next.x || prev.y !== next.y) diff.moved.push(id)
  }
  return diff
}
