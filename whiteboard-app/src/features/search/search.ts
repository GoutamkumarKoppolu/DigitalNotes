import type { Page } from '../../storage/db'

// F-WS-06: search a workspace's pages — titles, notes, canvas text and image text (OCR).

export type SearchSource = 'title' | 'notes' | 'canvas' | 'image text'

export interface SearchResult {
  pageId: string
  pageTitle: string
  source: SearchSource
  snippet: string
  elementId?: string // canvas text or the image the OCR text came from
}

const fold = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** ~40 characters either side of the first match, on one line. */
export function snippetAround(text: string, query: string): string | null {
  const at = fold(text).indexOf(fold(query))
  if (at < 0) return null
  const start = Math.max(0, at - 40)
  const end = Math.min(text.length, at + query.length + 40)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`
}

type El = {
  id: string
  type: string
  text?: string
  fileId?: string
  isDeleted?: boolean
}

export function searchPages(
  pages: Page[],
  query: string,
  limit = 50,
): SearchResult[] {
  const q = query.trim()
  if (q.length < 2) return []
  const results: SearchResult[] = []
  for (const page of pages) {
    const base = { pageId: page.id, pageTitle: page.title }
    const title = snippetAround(page.title, q)
    if (title) results.push({ ...base, source: 'title', snippet: title })
    const notes = snippetAround(page.notesMarkdown, q)
    if (notes) results.push({ ...base, source: 'notes', snippet: notes })
    const elements = page.canvas.elements as El[]
    for (const el of elements) {
      if (el.isDeleted || el.type !== 'text' || !el.text) continue
      const hit = snippetAround(el.text, q)
      if (hit)
        results.push({
          ...base,
          source: 'canvas',
          snippet: hit,
          elementId: el.id,
        })
    }
    for (const [hash, text] of Object.entries(page.ocr)) {
      const hit = snippetAround(text, q)
      if (!hit) continue
      const image = elements.find(
        (e) => !e.isDeleted && e.type === 'image' && e.fileId === hash,
      )
      results.push({
        ...base,
        source: 'image text',
        snippet: hit,
        elementId: image?.id,
      })
    }
    if (results.length >= limit) break
  }
  return results.slice(0, limit)
}

/** Fuzzy match for the command palette: all query characters in order (case-insensitive). */
export function fuzzyScore(label: string, query: string): number | null {
  const l = fold(label)
  const q = fold(query).replace(/\s+/g, '')
  if (!q) return 0
  let pos = -1
  let score = 0
  for (const ch of q) {
    const next = l.indexOf(ch, pos + 1)
    if (next < 0) return null
    score += next === pos + 1 ? 2 : 1 // reward consecutive letters
    pos = next
  }
  if (l.startsWith(fold(query).trim())) score += 10
  if (l.includes(fold(query).trim())) score += 5
  return score
}
