import { expect, test, vi } from 'vitest'

// The catalogue module imports Excalidraw (for building shapes in the browser); names are all
// this test needs.
vi.mock('@excalidraw/excalidraw', () => ({
  convertToExcalidrawElements: () => [],
}))
import {
  panelSections,
  SECTIONS,
} from '../../src/features/canvas/shapeSections'
import { SHAPE_CATEGORIES } from '../../src/features/canvas/shapes'

const items = Object.entries(SHAPE_CATEGORIES).flatMap(([category, shapes]) =>
  shapes.map((s, i) => ({
    id: `${category}-${i}`,
    name: `${category}: ${s.name}`,
  })),
)

test('the Shapes panel shows every built-in shape exactly once', () => {
  const shown = panelSections(items).flatMap((s) => s.ids)
  expect(shown.sort()).toEqual(items.map((i) => i.id).sort())
})

test('every name a section lists exists (a renamed shape fails here)', () => {
  const names = new Set(items.map((i) => i.name))
  expect(SECTIONS.flatMap((s) => s.names).filter((n) => !names.has(n))).toEqual(
    [],
  )
})

test('flowchart first, then the system-design groups; provider cloud sets start collapsed', () => {
  const sections = panelSections(items)
  expect(sections.slice(0, 4).map((s) => s.title)).toEqual([
    'Flowchart',
    'Clients & devices',
    'Networking & edge',
    'Compute & services',
  ])
  expect(sections.filter((s) => s.collapsed).map((s) => s.title)).toEqual([
    'Cloud services – AWS names',
    'Cloud services – Azure names',
    'Cloud services – Google Cloud names',
  ])
  expect(sections.every((s) => s.ids.length > 0)).toBe(true)
})
