import { expect, test } from 'vitest'
import { emptyCanvas } from '../../src/format/schema'
import {
  fuzzyScore,
  searchPages,
  snippetAround,
} from '../../src/features/search/search'
import type { Page } from '../../src/storage/db'

const page = (id: string, title: string, extra: Partial<Page> = {}): Page => ({
  id,
  workspaceId: 'w',
  title,
  slug: id,
  tags: [],
  createdAt: '',
  updatedAt: '',
  canvas: emptyCanvas(),
  notesMarkdown: '',
  ocr: {},
  links: [],
  ...extra,
})

test('P1-08 core: finds notes, canvas text and image text, with source and snippet', () => {
  const hash = 'a'.repeat(64)
  const pages = [
    page('p1', 'Arrays', {
      notesMarkdown: 'Remember the binary search template for sorted arrays.',
    }),
    page('p2', 'Screenshots', {
      canvas: {
        ...emptyCanvas(),
        elements: [
          { id: 'img', type: 'image', fileId: hash },
          { id: 't', type: 'text', text: 'Binary search tree' },
        ],
      },
      ocr: { [hash]: 'Binary Search: O(log n)' },
    }),
    page('p3', 'Graphs', { notesMarkdown: 'BFS and DFS' }),
  ]
  const results = searchPages(pages, 'binary search')
  expect(results.map((r) => [r.pageTitle, r.source, r.elementId])).toEqual([
    ['Arrays', 'notes', undefined],
    ['Screenshots', 'canvas', 't'],
    ['Screenshots', 'image text', 'img'],
  ])
  expect(results[0].snippet).toContain('binary search template')
})

test('ignores deleted elements, short queries; matches accents and case loosely', () => {
  const pages = [
    page('p', 'Café notes', {
      canvas: {
        ...emptyCanvas(),
        elements: [
          { id: 'gone', type: 'text', text: 'hidden word', isDeleted: true },
        ],
      },
    }),
  ]
  expect(searchPages(pages, 'hidden')).toEqual([])
  expect(searchPages(pages, 'c')).toEqual([])
  expect(searchPages(pages, 'CAFE')[0].source).toBe('title')
})

test('snippets are trimmed to one line around the match', () => {
  const long = `${'x'.repeat(100)} needle\nin the\nhaystack ${'y'.repeat(100)}`
  const s = snippetAround(long, 'needle')
  expect(s?.startsWith('…')).toBe(true)
  expect(s?.endsWith('…')).toBe(true)
  expect(s).not.toContain('\n')
  expect(snippetAround('abc', 'zzz')).toBeNull()
})

test('fuzzy command matching ranks prefix and substring matches first', () => {
  const lb = fuzzyScore('Insert shape: Load balancer', 'load bal')
  const lbFuzzy = fuzzyScore('Insert shape: Load balancer', 'ldblc')
  expect(lb).not.toBeNull()
  expect(lbFuzzy).not.toBeNull()
  expect(lb ?? 0).toBeGreaterThan(lbFuzzy ?? 0)
  expect(fuzzyScore('New page', 'xyz')).toBeNull()
  expect(fuzzyScore('New page', '')).toBe(0)
  expect(
    (fuzzyScore('New page', 'new') ?? 0) >
      (fuzzyScore('Renew page', 'new') ?? 0),
  ).toBe(true)
})
