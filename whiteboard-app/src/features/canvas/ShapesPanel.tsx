import type {
  ExcalidrawImperativeAPI,
  LibraryItem,
} from '@excalidraw/excalidraw/types'
import { useEffect, useMemo, useState } from 'react'
import { insertLibraryItem } from './api'
import { panelSections } from './shapeSections'
import { builtinLibrary } from './shapes'

// The Shapes tab of the board's sidebar: every built-in shape with its name, grouped and
// searchable (human request). Click to add it to the middle of the view, or drag it onto the
// board: Excalidraw accepts the same drag data as its own Library panel.

const LIBRARY_MIME = 'application/vnd.excalidrawlib+json'

/** SVG previews, made once per session and shown through <img> (nothing in them can run). */
const previews = new Map<string, string>()
async function preview(item: LibraryItem): Promise<string | undefined> {
  const cached = previews.get(item.id)
  if (cached) return cached
  try {
    const { exportToSvg } = await import('@excalidraw/excalidraw')
    const svg = await exportToSvg({
      elements: item.elements,
      appState: { exportBackground: false },
      files: null,
      skipInliningFonts: true, // CSP: fonts are not inlined (DECISIONS)
    })
    const url = URL.createObjectURL(
      new Blob([svg.outerHTML], { type: 'image/svg+xml' }),
    )
    previews.set(item.id, url)
    return url
  } catch {
    return undefined // the name still says what it is
  }
}

const label = (item: LibraryItem) => (item.name ?? '').split(': ').pop() ?? ''

function ShapeButton({
  item,
  api,
}: {
  item: LibraryItem
  api: ExcalidrawImperativeAPI
}) {
  const [src, setSrc] = useState(() => previews.get(item.id))
  useEffect(() => {
    if (src) return
    let live = true
    void preview(item).then((url) => live && setSrc(url))
    return () => {
      live = false
    }
  }, [item, src])
  return (
    <li>
      <button
        className="shape-tile"
        draggable
        aria-label={`Add ${label(item)}`}
        title={`${label(item)}: click to add, or drag onto the board`}
        onClick={() => insertLibraryItem(api, item)}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'copy'
          e.dataTransfer.setData(
            LIBRARY_MIME,
            JSON.stringify({
              type: 'excalidrawlib',
              version: 2,
              source: location.origin,
              libraryItems: [item],
            }),
          )
        }}
      >
        <span className="shape-preview">
          {src && <img src={src} alt="" draggable={false} />}
        </span>
        <span className="shape-name">{label(item)}</span>
      </button>
    </li>
  )
}

export function ShapesPanel({ api }: { api: ExcalidrawImperativeAPI }) {
  const [query, setQuery] = useState('')
  const items = builtinLibrary()
  const sections = useMemo(() => {
    const byId = new Map(items.map((i) => [i.id, i]))
    return panelSections(items).map((s) => ({
      ...s,
      items: s.ids.flatMap((id) => byId.get(id) ?? []),
    }))
  }, [items])
  const q = query.trim().toLowerCase()
  const shown = sections
    .map((s) => ({
      ...s,
      items: q
        ? s.items.filter((i) =>
            `${s.title} ${label(i)}`.toLowerCase().includes(q),
          )
        : s.items,
    }))
    .filter((s) => s.items.length)

  return (
    <div className="shapes-panel">
      <input
        type="search"
        aria-label="Search shapes"
        placeholder="Search shapes, e.g. database, queue, Lambda"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p className="shapes-hint">
        Click a shape to add it, or drag it onto the board.
      </p>
      {shown.map((s) => (
        <details key={s.title} open={q ? true : !s.collapsed}>
          <summary>
            {s.title} <span className="shapes-count">{s.items.length}</span>
          </summary>
          <ul className="shape-grid" aria-label={s.title}>
            {s.items.map((item) => (
              <ShapeButton key={item.id} item={item} api={api} />
            ))}
          </ul>
        </details>
      ))}
      {!shown.length && <p className="shapes-hint">No shapes match.</p>}
    </div>
  )
}
