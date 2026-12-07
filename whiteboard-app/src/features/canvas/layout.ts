import dagre from '@dagrejs/dagre'

// F-DG-04: tidy a diagram top-down or left-right with dagre (MIT; elkjs is EPL/GPL, see DECISIONS).
// Groups move as one unit, labels follow their containers, connectors keep their bindings and
// are re-routed as straight lines between the moved shapes.

export interface LayoutElement {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
  groupIds: readonly string[]
  isDeleted?: boolean
  containerId?: string | null
  startBinding?: { elementId: string } | null
  endBinding?: { elementId: string } | null
  points?: readonly (readonly [number, number])[]
}

type Box = { minX: number; minY: number; maxX: number; maxY: number }

export function autoLayout<T extends LayoutElement>(
  elements: readonly T[],
  selected: ReadonlySet<string>,
  direction: 'TB' | 'LR',
): T[] {
  const live = elements.filter(
    (e) => !e.isDeleted && (selected.size === 0 || selected.has(e.id)),
  )
  const byId = new Map(elements.map((e) => [e.id, e]))
  const unitOf = (e: LayoutElement): string | null => {
    if (e.containerId) {
      const c = byId.get(e.containerId)
      return c ? unitOf(c) : null
    }
    if (e.groupIds.length) return `g:${e.groupIds[e.groupIds.length - 1]}` // outermost group
    if (e.type === 'arrow') return null // edges, not nodes
    return e.id
  }

  const units = new Map<string, Box>()
  for (const e of live) {
    const key = unitOf(e)
    if (!key) continue
    const b = units.get(key) ?? {
      minX: Infinity,
      minY: Infinity,
      maxX: -Infinity,
      maxY: -Infinity,
    }
    units.set(key, {
      minX: Math.min(b.minX, e.x),
      minY: Math.min(b.minY, e.y),
      maxX: Math.max(b.maxX, e.x + e.width),
      maxY: Math.max(b.maxY, e.y + e.height),
    })
  }
  if (units.size < 2) return [...elements]

  const g = new dagre.graphlib.Graph()
  g.setGraph({
    rankdir: direction,
    nodesep: 60,
    ranksep: 90,
    marginx: 0,
    marginy: 0,
  })
  g.setDefaultEdgeLabel(() => ({}))
  for (const [key, b] of units)
    g.setNode(key, { width: b.maxX - b.minX, height: b.maxY - b.minY })
  const edges = live.filter((e) => e.type === 'arrow' && !e.groupIds.length)
  for (const a of edges) {
    const from = a.startBinding && byId.get(a.startBinding.elementId)
    const to = a.endBinding && byId.get(a.endBinding.elementId)
    const s = from && unitOf(from)
    const t = to && unitOf(to)
    if (s && t && s !== t && units.has(s) && units.has(t)) g.setEdge(s, t)
  }
  dagre.layout(g)

  // Keep the diagram where it was: anchor the laid-out result at the old top-left corner.
  const oldLeft = Math.min(...[...units.values()].map((b) => b.minX))
  const oldTop = Math.min(...[...units.values()].map((b) => b.minY))
  const placed = new Map<string, Box>()
  for (const key of units.keys()) {
    const n = g.node(key)
    placed.set(key, {
      minX: n.x - n.width / 2,
      minY: n.y - n.height / 2,
      maxX: n.x + n.width / 2,
      maxY: n.y + n.height / 2,
    })
  }
  const newLeft = Math.min(...[...placed.values()].map((b) => b.minX))
  const newTop = Math.min(...[...placed.values()].map((b) => b.minY))
  const delta = new Map<string, [number, number]>()
  for (const [key, b] of units) {
    const p = placed.get(key) as Box
    delta.set(key, [
      p.minX - newLeft + oldLeft - b.minX,
      p.minY - newTop + oldTop - b.minY,
    ])
  }

  const moved = elements.map((e) => {
    const key = live.includes(e) ? unitOf(e) : null
    const d = key ? delta.get(key) : undefined
    return d ? { ...e, x: e.x + d[0], y: e.y + d[1] } : e
  })
  const movedById = new Map(moved.map((e) => [e.id, e]))
  const boxOf = (id: string) => {
    const e = movedById.get(id)
    return (
      e && {
        cx: e.x + e.width / 2,
        cy: e.y + e.height / 2,
        w: e.width,
        h: e.height,
        x: e.x,
        y: e.y,
      }
    )
  }
  return moved.map((e) => {
    if (
      e.type !== 'arrow' ||
      !live.includes(e) ||
      !e.startBinding ||
      !e.endBinding
    )
      return e
    const s = boxOf(e.startBinding.elementId)
    const t = boxOf(e.endBinding.elementId)
    if (!s || !t) return e
    const [sx, sy, tx, ty] =
      direction === 'TB'
        ? [s.cx, s.y + s.h, t.cx, t.y]
        : [s.x + s.w, s.cy, t.x, t.cy]
    const gap = 6 // leave room for Excalidraw's binding gap
    const len = Math.hypot(tx - sx, ty - sy) || 1
    const [ux, uy] = [(tx - sx) / len, (ty - sy) / len]
    const start: [number, number] = [sx + ux * gap, sy + uy * gap]
    const end: [number, number] = [tx - ux * gap, ty - uy * gap]
    return {
      ...e,
      x: start[0],
      y: start[1],
      width: Math.abs(end[0] - start[0]),
      height: Math.abs(end[1] - start[1]),
      points: [
        [0, 0],
        [end[0] - start[0], end[1] - start[1]],
      ],
    }
  })
}
