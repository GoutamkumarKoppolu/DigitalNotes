import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { addLibrary, getCanvasApi } from '../features/canvas/api'
import { db } from '../storage/db'
import { Modal } from './ui/Modal'

// Community shape libraries, bundled from excalidraw/excalidraw-libraries (MIT) and served from
// our own origin (spec §0.2 rule 2). Each file downloads only when the user adds it.
// DECISIONS 2026-12-07; the reviewed list is scripts/community-libraries.json.

const BASE = '/libraries/'
const SOURCE = 'https://github.com/excalidraw/excalidraw-libraries'

const index = z.array(
  z.object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string(),
    description: z.string(),
    authors: z.array(z.string()),
    preview: z.string().regex(/^[a-z0-9-]+\.(png|jpg|webp)$/),
    items: z.number(),
    bytes: z.number(),
  }),
)
type Lib = z.infer<typeof index>[number]

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`

/** Libraries already in the user's Library panel, from the item ids' `c-<library>-` prefix. */
async function addedIds(): Promise<Set<string>> {
  const items = ((await db.settings.get('library'))?.value ?? []) as {
    id: string
  }[]
  return new Set(
    items.flatMap((i) => /^c-([a-z0-9-]+)-\d+$/.exec(i.id)?.[1] ?? []),
  )
}

export function CommunityLibraries({ onClose }: { onClose: () => void }) {
  const [libs, setLibs] = useState<Lib[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [added, setAdded] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`${BASE}index.json`)
        if (!res.ok) throw new Error(String(res.status))
        setLibs(index.parse(await res.json()))
        setAdded(await addedIds())
      } catch {
        setError(
          "Couldn't load the community libraries. If you're offline, try again when you're back online.",
        )
      }
    })()
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (libs ?? []).filter((l) =>
      `${l.name} ${l.description} ${l.authors.join(' ')}`
        .toLowerCase()
        .includes(q),
    )
  }, [libs, query])

  async function add(lib: Lib) {
    const api = getCanvasApi()
    if (!api) return setError('Open a page first, then add a library.')
    setBusy(lib.id)
    try {
      const res = await fetch(`${BASE}${lib.id}.excalidrawlib`)
      if (!res.ok) throw new Error(String(res.status))
      await addLibrary(api, await res.blob())
      setAdded((s) => new Set(s).add(lib.id))
    } catch {
      setError(`Couldn't add “${lib.name}”. Try again.`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal title="Community libraries" onClose={onClose}>
      <p className="muted">
        System-design and flowchart shape sets shared by the Excalidraw
        community. Add one and its shapes appear in the <strong>Library</strong>{' '}
        panel, next to InkVault&apos;s built-in shapes. Company logo sets are
        not included.
      </p>
      <input
        type="search"
        aria-label="Search community libraries"
        placeholder="Search, e.g. C4, UML, queue"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      {!libs && !error && <p role="status">Loading libraries…</p>}
      {libs && (
        <p className="muted" role="status">
          {shown.length} of {libs.length} libraries
        </p>
      )}
      <ul className="library-grid" aria-label="Community libraries">
        {shown.map((lib) => (
          <li key={lib.id} className="library-card">
            <span className="template-preview">
              <img src={BASE + lib.preview} alt="" loading="lazy" />
            </span>
            <span className="library-title">
              <span className="template-name">{lib.name}</span>
              <span className="badge">Community</span>
            </span>
            <span className="template-about">{lib.description}</span>
            <span className="template-about">
              {lib.authors.length ? `By ${lib.authors.join(', ')} · ` : ''}
              {lib.items} {lib.items === 1 ? 'shape' : 'shapes'} ·{' '}
              {size(lib.bytes)}
            </span>
            <button
              className={added.has(lib.id) ? undefined : 'primary'}
              disabled={busy !== null}
              aria-label={`Add ${lib.name}`}
              onClick={() => void add(lib)}
            >
              {busy === lib.id
                ? 'Adding…'
                : added.has(lib.id)
                  ? 'Added ✓'
                  : 'Add to library'}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted">
        From{' '}
        <a href={SOURCE} target="_blank" rel="noopener noreferrer">
          excalidraw-libraries
        </a>{' '}
        (MIT licence), credited to each library&apos;s authors.
      </p>
    </Modal>
  )
}
