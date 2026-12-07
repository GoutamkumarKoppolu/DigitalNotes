import { useEffect, useState } from 'react'
import { searchPages, type SearchResult } from '../features/search/search'
import type { Page } from '../storage/db'
import { listPages } from '../storage/repo'
import { Modal } from './ui/Modal'

// F-WS-06 (Ctrl/Cmd+Shift+F): search every page of the workspace, including image text.

export function SearchDialog({
  workspaceId,
  onOpen,
  onClose,
}: {
  workspaceId: string
  onOpen: (r: SearchResult) => void
  onClose: () => void
}) {
  const [pages, setPages] = useState<Page[]>([])
  const [query, setQuery] = useState('')
  useEffect(() => {
    void listPages(workspaceId).then(setPages)
  }, [workspaceId])
  const results = searchPages(pages, query)
  return (
    <Modal title="Search all pages" onClose={onClose}>
      <input
        type="search"
        aria-label="Search all pages"
        placeholder="Notes, text on boards, text in images…"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="search-results" aria-label="Search results">
        {results.map((r, i) => (
          <li key={`${r.pageId}-${r.source}-${r.elementId ?? i}`}>
            <button
              className="search-result"
              onClick={() => {
                onClose()
                onOpen(r)
              }}
            >
              <span className="result-page">{r.pageTitle}</span>
              <span className="badge">{r.source}</span>
              <span className="result-snippet">{r.snippet}</span>
            </button>
          </li>
        ))}
        {query.trim().length >= 2 && !results.length && (
          <li className="muted">Nothing found.</li>
        )}
      </ul>
      <div className="modal-actions">
        <button onClick={onClose}>Close</button>
      </div>
    </Modal>
  )
}
