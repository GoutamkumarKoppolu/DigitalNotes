import { expect, test } from 'vitest'
import {
  autoLayout,
  type LayoutElement,
} from '../../src/features/canvas/layout'

const node = (
  id: string,
  x: number,
  y: number,
  extra: Partial<LayoutElement> = {},
): LayoutElement => ({
  id,
  type: 'rectangle',
  x,
  y,
  width: 120,
  height: 60,
  groupIds: [],
  ...extra,
})
const edge = (id: string, from: string, to: string): LayoutElement => ({
  id,
  type: 'arrow',
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  groupIds: [],
  startBinding: { elementId: from },
  endBinding: { elementId: to },
  points: [
    [0, 0],
    [1, 1],
  ],
})

const overlaps = (a: LayoutElement, b: LayoutElement) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height

test('P2-05 core: a messy 12-node diagram ends with no overlaps and connectors still bound', () => {
  const nodes = Array.from({ length: 12 }, (_, i) =>
    node(`n${i}`, (i * 37) % 90, (i * 53) % 70),
  ) // all piled up
  const edges = nodes
    .slice(1)
    .map((n, i) => edge(`e${i}`, `n${Math.floor(i / 2)}`, n.id))
  const result = autoLayout([...nodes, ...edges], new Set(), 'TB')
  const laidOut = result.filter((e) => e.type === 'rectangle')
  for (let i = 0; i < laidOut.length; i++)
    for (let j = i + 1; j < laidOut.length; j++)
      expect(overlaps(laidOut[i], laidOut[j])).toBe(false)
  for (const e of result.filter((x) => x.type === 'arrow')) {
    const orig = edges.find((x) => x.id === e.id)
    expect(e.startBinding).toEqual(orig?.startBinding)
    expect(e.endBinding).toEqual(orig?.endBinding)
    const from = result.find(
      (x) => x.id === e.startBinding?.elementId,
    ) as LayoutElement
    expect(e.y).toBeGreaterThanOrEqual(from.y + from.height) // top-down: leaves below its source
  }
  // The root is above every child.
  const root = laidOut.find((n) => n.id === 'n0') as LayoutElement
  expect(laidOut.every((n) => n.id === 'n0' || n.y > root.y)).toBe(true)
})

test('left-right layout, groups move as one unit, labels follow, unselected shapes stay put', () => {
  const a = node('a', 0, 0)
  const label = {
    ...node('a-text', 10, 10, { type: 'text', containerId: 'a' }),
    width: 50,
    height: 20,
  }
  const g1 = node('g1', 5, 5, { groupIds: ['grp'] })
  const g2 = node('g2', 30, 30, { groupIds: ['grp'] })
  const stay = node('stay', 999, 999)
  const e = edge('e', 'a', 'g1')
  const result = autoLayout(
    [a, label, g1, g2, stay, e],
    new Set(['a', 'a-text', 'g1', 'g2', 'e']),
    'LR',
  )
  const by = (id: string) => result.find((x) => x.id === id) as LayoutElement
  expect(by('g1').x - by('a').x).toBeGreaterThan(120) // to the right of its source
  expect(by('g2').x - by('g1').x).toBe(25) // the group kept its shape
  expect(by('a-text').x - by('a').x).toBe(10) // the label moved with its box
  expect(by('stay')).toEqual(stay)
})

test('fewer than two shapes: nothing to lay out', () => {
  const only = node('only', 3, 4)
  expect(autoLayout([only], new Set(), 'TB')).toEqual([only])
})
