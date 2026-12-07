import { convertToExcalidrawElements } from '@excalidraw/excalidraw'
import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { LibraryItem } from '@excalidraw/excalidraw/types'

// Built-in shape library (F-DG-02, F-DG-05, F-DG-06, F-NT-03 and the human's "as many shapes and
// system design components as possible" request, DECISIONS 2026-12-03). Original, generic
// drawings only: no vendor icons (open decision D3). Each shape is an Excalidraw library item,
// so users drag it from the canvas's own Library panel.

type S = ExcalidrawElementSkeleton
type Pt = [number, number]

export const BUILTIN_PREFIX = 'wb-'

const C = {
  ink: '#1e1e1e',
  blue: '#a5d8ff',
  green: '#b2f2bb',
  yellow: '#ffec99',
  red: '#ffc9c9',
  violet: '#d0bfff',
  teal: '#96f2d7',
  orange: '#ffd8a8',
  gray: '#e9ecef',
  pink: '#fcc2d7',
  cyan: '#99e9f2',
  none: 'transparent',
}

const style = (bg = C.none, dashed = false) => ({
  strokeColor: C.ink,
  backgroundColor: bg,
  fillStyle: 'solid' as const,
  strokeWidth: 2,
  roughness: 0,
  strokeStyle: dashed ? ('dashed' as const) : ('solid' as const),
})

type Opts = {
  bg?: string
  label?: string
  dashed?: boolean
  rounded?: boolean
  size?: number
}

const lbl = (o: Opts) =>
  o.label ? { label: { text: o.label, fontSize: o.size ?? 16 } } : {}

function rect(x: number, y: number, w: number, h: number, o: Opts = {}): S {
  return {
    type: 'rectangle',
    x,
    y,
    width: w,
    height: h,
    ...style(o.bg, o.dashed),
    ...(o.rounded ? { roundness: { type: 3 } } : {}),
    ...lbl(o),
  } as S
}
const ellipse = (x: number, y: number, w: number, h: number, o: Opts = {}): S =>
  ({
    type: 'ellipse',
    x,
    y,
    width: w,
    height: h,
    ...style(o.bg, o.dashed),
    ...lbl(o),
  }) as S
const diamond = (x: number, y: number, w: number, h: number, o: Opts = {}): S =>
  ({
    type: 'diamond',
    x,
    y,
    width: w,
    height: h,
    ...style(o.bg, o.dashed),
    ...lbl(o),
  }) as S

/** A line through absolute points; closed shapes repeat the first point so Excalidraw fills them. */
function poly(
  points: Pt[],
  o: { bg?: string; open?: boolean; dashed?: boolean } = {},
): S {
  const pts = o.open ? points : [...points, points[0]]
  const [x0, y0] = pts[0]
  return {
    type: 'line',
    x: x0,
    y: y0,
    // library boundary: Excalidraw brands point tuples as LocalPoint
    points: pts.map(([x, y]) => [x - x0, y - y0]) as never,
    ...style(o.open ? C.none : o.bg, o.dashed),
  } as S
}
const line = (...points: Pt[]) => poly(points, { open: true })

/** Text centred on (cx, cy); positioned after measuring in `build`. */
const text = (cx: number, cy: number, value: string, size = 16): S =>
  ({
    type: 'text',
    x: cx,
    y: cy,
    text: value,
    fontSize: size,
    textAlign: 'center',
    customData: { wbCenter: [cx, cy] },
  }) as S

/** Move skeletons (and the centre of centred text) by dx, dy. */
const shift = (shapes: S[], dx: number, dy = 0): S[] =>
  shapes.map((s) => {
    const center = (s.customData as { wbCenter?: Pt } | undefined)?.wbCenter
    return {
      ...s,
      x: (s.x ?? 0) + dx,
      y: (s.y ?? 0) + dy,
      ...(center
        ? { customData: { wbCenter: [center[0] + dx, center[1] + dy] } }
        : {}),
    } as S
  })

/** Points of an elliptical arc, for cylinders, clouds and waves. */
function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  steps = 12,
): Pt[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as Pt
  })
}

// ---------- composite shapes ----------

function cylinder(w: number, h: number, label: string, bg: string): S[] {
  const ry = 12
  const outline = [
    ...arc(w / 2, ry, w / 2, ry, 180, 360),
    ...arc(w / 2, h - ry, w / 2, ry, 0, 180),
  ]
  return [
    poly(outline, { bg }),
    poly(arc(w / 2, ry, w / 2, ry, 0, 180), { open: true }),
    text(w / 2, h / 2 + 6, label),
  ]
}

function documentShape(
  w: number,
  h: number,
  label: string,
  bg: string,
  x = 0,
  y = 0,
): S[] {
  const wave = Array.from(
    { length: 13 },
    (_, i) =>
      [
        x + w - (w * i) / 12,
        y + h - 8 + 8 * Math.sin((i / 12) * 2 * Math.PI),
      ] as Pt,
  )
  return [
    poly([[x, y], [x + w, y], ...wave], { bg }),
    ...(label ? [text(x + w / 2, y + h / 2 - 4, label)] : []),
  ]
}

function cloud(w: number, h: number, label: string, bg: string): S[] {
  const pts = [
    ...arc(w * 0.25, h * 0.6, w * 0.22, h * 0.3, 90, 270, 8),
    ...arc(w * 0.45, h * 0.35, w * 0.22, h * 0.3, 180, 340, 8),
    ...arc(w * 0.72, h * 0.42, w * 0.2, h * 0.3, 230, 400, 8),
    ...arc(w * 0.62, h * 0.72, w * 0.3, h * 0.25, 0, 180, 8),
  ]
  return [poly(pts, { bg }), text(w / 2, h * 0.58, label)]
}

const labelledPoly = (
  points: Pt[],
  label: string,
  bg: string,
  cx: number,
  cy: number,
): S[] => [poly(points, { bg }), text(cx, cy, label)]

const card = (
  label: string,
  bg: string,
  icon: string,
  w = 160,
  h = 80,
): S[] => [
  rect(0, 0, w, h, { bg, rounded: true }),
  text(w / 2, h / 2 - 10, icon, 22),
  text(w / 2, h / 2 + 16, label),
]

const stack = (label: string, bg: string): S[] => [
  rect(16, 0, 160, 70, { bg, rounded: true }),
  rect(8, 8, 160, 70, { bg, rounded: true }),
  rect(0, 16, 160, 70, { bg, rounded: true, label }),
]

const stickFigure = (label: string): S[] => [
  ellipse(20, 0, 24, 24, { bg: C.none }),
  line([32, 24], [32, 60]),
  line([12, 36], [52, 36]),
  line([32, 60], [16, 88]),
  line([32, 60], [48, 88]),
  text(32, 104, label),
]

const queue = (label: string, bg: string): S[] => [
  rect(0, 0, 180, 56, { bg }),
  ...[36, 72, 108, 144].map((x) => line([x, 0], [x, 56])),
  text(90, 74, label),
]

// ---------- catalogue ----------

type Shape = { name: string; build: () => S[] }

const flowchart: Shape[] = [
  {
    name: 'Start / End',
    build: () => [
      rect(0, 0, 160, 60, { bg: C.green, rounded: true, label: 'Start' }),
    ],
  },
  {
    name: 'Process',
    build: () => [rect(0, 0, 160, 70, { bg: C.blue, label: 'Process' })],
  },
  {
    name: 'Decision',
    build: () => [
      diamond(0, 0, 160, 110, { bg: C.yellow, label: 'Decision?' }),
    ],
  },
  {
    name: 'Input / Output',
    build: () =>
      labelledPoly(
        [
          [24, 0],
          [184, 0],
          [160, 70],
          [0, 70],
        ],
        'Input / Output',
        C.violet,
        92,
        35,
      ),
  },
  { name: 'Document', build: () => documentShape(160, 80, 'Document', C.red) },
  {
    name: 'Multiple documents',
    build: () => [
      ...documentShape(160, 80, '', C.red, 12, 0),
      ...documentShape(160, 80, '', C.red, 6, 6),
      ...documentShape(160, 80, 'Documents', C.red, 0, 12),
    ],
  },
  { name: 'Database', build: () => cylinder(140, 100, 'Database', C.teal) },
  {
    name: 'Predefined process',
    build: () => [
      rect(0, 0, 180, 70, { bg: C.blue, label: 'Subroutine' }),
      line([16, 0], [16, 70]),
      line([164, 0], [164, 70]),
    ],
  },
  {
    name: 'Manual input',
    build: () =>
      labelledPoly(
        [
          [0, 24],
          [160, 0],
          [160, 70],
          [0, 70],
        ],
        'Manual input',
        C.violet,
        80,
        44,
      ),
  },
  {
    name: 'Manual operation',
    build: () =>
      labelledPoly(
        [
          [0, 0],
          [180, 0],
          [150, 70],
          [30, 70],
        ],
        'Manual step',
        C.orange,
        90,
        35,
      ),
  },
  {
    name: 'Preparation',
    build: () =>
      labelledPoly(
        [
          [30, 0],
          [150, 0],
          [180, 35],
          [150, 70],
          [30, 70],
          [0, 35],
        ],
        'Preparation',
        C.orange,
        90,
        35,
      ),
  },
  {
    name: 'Delay',
    build: () =>
      labelledPoly(
        [[0, 0], [110, 0], ...arc(110, 35, 40, 35, 270, 450), [0, 70]],
        'Delay',
        C.gray,
        70,
        35,
      ),
  },
  {
    name: 'Display',
    build: () =>
      labelledPoly(
        [
          [30, 0],
          [140, 0],
          ...arc(140, 35, 30, 35, 270, 450),
          [30, 70],
          [0, 35],
        ],
        'Display',
        C.cyan,
        90,
        35,
      ),
  },
  {
    name: 'Off-page connector',
    build: () =>
      labelledPoly(
        [
          [0, 0],
          [80, 0],
          [80, 56],
          [40, 84],
          [0, 56],
        ],
        'A',
        C.gray,
        40,
        34,
      ),
  },
  {
    name: 'On-page connector',
    build: () => [ellipse(0, 0, 50, 50, { bg: C.gray, label: '1' })],
  },
  {
    name: 'Merge',
    build: () =>
      labelledPoly(
        [
          [0, 0],
          [100, 0],
          [50, 80],
        ],
        '',
        C.gray,
        50,
        30,
      ),
  },
  {
    name: 'Extract',
    build: () =>
      labelledPoly(
        [
          [50, 0],
          [100, 80],
          [0, 80],
        ],
        '',
        C.gray,
        50,
        50,
      ),
  },
  {
    name: 'Loop limit',
    build: () =>
      labelledPoly(
        [
          [20, 0],
          [140, 0],
          [160, 20],
          [160, 70],
          [0, 70],
          [0, 20],
        ],
        'Loop',
        C.orange,
        80,
        42,
      ),
  },
  {
    name: 'Annotation',
    build: () => [
      line([20, 0], [0, 0], [0, 70], [20, 70]),
      text(90, 35, 'Comment'),
    ],
  },
  {
    name: 'Summing junction',
    build: () => [
      ellipse(0, 0, 60, 60, { bg: C.none }),
      line([9, 9], [51, 51]),
      line([51, 9], [9, 51]),
    ],
  },
  {
    name: 'Or',
    build: () => [
      ellipse(0, 0, 60, 60, { bg: C.none }),
      line([30, 0], [30, 60]),
      line([0, 30], [60, 30]),
    ],
  },
  {
    name: 'Sticky note',
    build: () => [
      rect(0, 0, 180, 140, { bg: C.yellow, label: 'Note', size: 20 }),
    ],
  },
]

const systemDesign: Shape[] = [
  { name: 'User', build: () => stickFigure('User') },
  {
    name: 'Client (browser)',
    build: () => [
      rect(0, 0, 180, 110, { bg: C.blue, rounded: true }),
      line([0, 24], [180, 24]),
      ...[14, 30, 46].map((x) => ellipse(x - 5, 7, 10, 10, { bg: C.ink })),
      text(90, 66, 'Web client'),
    ],
  },
  {
    name: 'Mobile app',
    build: () => [
      rect(0, 0, 80, 140, { bg: C.blue, rounded: true }),
      ellipse(32, 118, 16, 16, { bg: C.none }),
      text(40, 60, 'Mobile'),
    ],
  },
  {
    name: 'Desktop app',
    build: () => [
      rect(0, 0, 170, 100, { bg: C.blue }),
      line([70, 100], [60, 124], [110, 124], [100, 100]),
      text(85, 50, 'Desktop app'),
    ],
  },
  { name: 'IoT device', build: () => card('IoT device', C.blue, '📡') },
  { name: 'Internet', build: () => cloud(200, 120, 'Internet', C.gray) },
  { name: 'DNS', build: () => card('DNS', C.violet, '🌐') },
  { name: 'CDN', build: () => [...cloud(200, 120, 'CDN', C.cyan)] },
  {
    name: 'Firewall / WAF',
    build: () =>
      labelledPoly(
        [
          [0, 0],
          [120, 0],
          [120, 60],
          [60, 110],
          [0, 60],
        ],
        'WAF',
        C.red,
        60,
        42,
      ),
  },
  {
    name: 'Load balancer',
    build: () => [
      ellipse(0, 0, 150, 90, { bg: C.violet, label: 'Load balancer' }),
      line([150, 45], [200, 10]),
      line([150, 45], [200, 45]),
      line([150, 45], [200, 80]),
    ],
  },
  {
    name: 'API gateway',
    build: () =>
      labelledPoly(
        [
          [30, 0],
          [170, 0],
          [200, 45],
          [170, 90],
          [30, 90],
          [0, 45],
        ],
        'API gateway',
        C.violet,
        100,
        45,
      ),
  },
  { name: 'Reverse proxy', build: () => card('Reverse proxy', C.violet, '⇄') },
  { name: 'Rate limiter', build: () => card('Rate limiter', C.orange, '⏱') },
  { name: 'Auth / identity', build: () => card('Auth service', C.pink, '🔑') },
  {
    name: 'Service',
    build: () => [
      rect(0, 0, 170, 80, { bg: C.green, rounded: true, label: 'Service' }),
    ],
  },
  { name: 'Microservices', build: () => stack('Services', C.green) },
  {
    name: 'Server',
    build: () => [
      rect(0, 0, 140, 120, { bg: C.gray }),
      line([0, 40], [140, 40]),
      line([0, 80], [140, 80]),
      ...[20, 60, 100].map((y) => ellipse(112, y - 5, 10, 10, { bg: C.green })),
      text(56, 140, 'Server'),
    ],
  },
  { name: 'Serverless function', build: () => card('Function', C.orange, 'λ') },
  {
    name: 'Container',
    build: () => [
      rect(0, 0, 170, 90, {
        bg: C.cyan,
        dashed: true,
        rounded: true,
        label: 'Container',
      }),
    ],
  },
  {
    name: 'Kubernetes cluster',
    build: () => [
      rect(0, 0, 360, 220, { dashed: true, rounded: true }),
      text(70, 18, '☸ Cluster'),
      rect(20, 50, 150, 70, { bg: C.cyan, rounded: true, label: 'Pod' }),
      rect(190, 50, 150, 70, { bg: C.cyan, rounded: true, label: 'Pod' }),
      rect(105, 135, 150, 70, { bg: C.cyan, rounded: true, label: 'Pod' }),
    ],
  },
  { name: 'Worker', build: () => card('Worker', C.green, '⚙') },
  { name: 'Scheduler / cron', build: () => card('Scheduler', C.orange, '🕒') },
  {
    name: 'Cache',
    build: () => [
      rect(0, 0, 160, 80, { bg: C.red, rounded: true }),
      text(80, 28, '⚡', 22),
      text(80, 56, 'Cache'),
    ],
  },
  { name: 'Database (SQL)', build: () => cylinder(140, 110, 'SQL DB', C.teal) },
  {
    name: 'NoSQL database',
    build: () => cylinder(140, 110, 'NoSQL DB', C.green),
  },
  {
    name: 'Read replica',
    build: () => [...cylinder(120, 100, 'Replica', C.gray)],
  },
  {
    name: 'Sharded database',
    build: () => [
      ...cylinder(100, 90, 'Shard 1', C.teal),
      ...shift(cylinder(100, 90, 'Shard 2', C.teal), 120),
    ],
  },
  {
    name: 'Data warehouse',
    build: () => cylinder(180, 110, 'Warehouse', C.violet),
  },
  {
    name: 'Data lake',
    build: () =>
      labelledPoly(
        [...arc(110, 20, 110, 20, 180, 360), ...arc(110, 70, 110, 40, 0, 180)],
        'Data lake',
        C.cyan,
        110,
        60,
      ),
  },
  { name: 'Search index', build: () => card('Search index', C.yellow, '🔍') },
  {
    name: 'Object storage',
    build: () =>
      labelledPoly(
        [
          [0, 0],
          [150, 0],
          [130, 110],
          [20, 110],
        ],
        'Object storage',
        C.orange,
        75,
        55,
      ),
  },
  { name: 'File storage', build: () => card('File storage', C.orange, '📁') },
  { name: 'Message queue', build: () => queue('Queue', C.yellow) },
  {
    name: 'Pub/Sub topic',
    build: () => [
      ...queue('Topic', C.pink),
      line([180, 28], [220, 8]),
      line([180, 28], [220, 48]),
    ],
  },
  {
    name: 'Event stream',
    build: () => [
      rect(0, 0, 220, 56, { bg: C.violet }),
      ...[44, 88, 132, 176].map((x) => line([x, 0], [x, 56])),
      line([200, 28], [240, 28]),
      text(110, 74, 'Event stream'),
    ],
  },
  {
    name: 'Notification service',
    build: () => card('Notifications', C.yellow, '🔔'),
  },
  { name: 'Email / SMS', build: () => card('Email / SMS', C.yellow, '✉') },
  { name: 'Payment gateway', build: () => card('Payments', C.green, '💳') },
  {
    name: 'Third-party API',
    build: () => [
      rect(0, 0, 170, 80, {
        bg: C.gray,
        dashed: true,
        rounded: true,
        label: 'External API',
      }),
    ],
  },
  { name: 'Webhook', build: () => card('Webhook', C.gray, '↪') },
  {
    name: 'Monitoring / metrics',
    build: () => card('Monitoring', C.cyan, '📈'),
  },
  { name: 'Logging', build: () => [...documentShape(150, 90, 'Logs', C.gray)] },
  { name: 'Tracing', build: () => card('Tracing', C.cyan, '⋯') },
  { name: 'Analytics', build: () => card('Analytics', C.violet, '📊') },
  { name: 'ML model', build: () => card('ML model', C.pink, '🧠') },
  { name: 'Secrets vault', build: () => card('Secrets', C.red, '🔒') },
  { name: 'Config service', build: () => card('Config', C.gray, '⚙') },
  {
    name: 'Region / VPC boundary',
    build: () => [
      rect(0, 0, 420, 260, { dashed: true }),
      text(70, 18, 'Region / VPC'),
    ],
  },
  {
    name: 'Availability zone',
    build: () => [
      rect(0, 0, 300, 200, { dashed: true, rounded: true, bg: C.none }),
      text(70, 18, 'Zone A'),
    ],
  },
]

const uml: Shape[] = [
  {
    name: 'Class',
    build: () => [
      rect(0, 0, 180, 36, { bg: C.yellow, label: 'ClassName' }),
      rect(0, 36, 180, 60, { bg: C.none }),
      text(90, 66, '- field: Type'),
      rect(0, 96, 180, 60, { bg: C.none }),
      text(90, 126, '+ method(): Type'),
    ],
  },
  {
    name: 'Interface',
    build: () => [
      rect(0, 0, 180, 50, { bg: C.green }),
      text(90, 16, '«interface»', 14),
      text(90, 34, 'Name'),
      rect(0, 50, 180, 60, { bg: C.none }),
      text(90, 80, '+ method()'),
    ],
  },
  { name: 'Actor', build: () => stickFigure('Actor') },
  {
    name: 'Use case',
    build: () => [ellipse(0, 0, 180, 80, { bg: C.blue, label: 'Use case' })],
  },
  {
    name: 'System boundary',
    build: () => [
      rect(0, 0, 320, 240, { bg: C.none }),
      text(160, 18, 'System'),
    ],
  },
  {
    name: 'Lifeline',
    build: () => [
      rect(0, 0, 140, 50, { bg: C.blue, label: ':Object' }),
      { ...line([70, 50], [70, 300]), strokeStyle: 'dashed' } as S,
    ],
  },
  {
    name: 'Activation bar',
    build: () => [rect(0, 0, 16, 120, { bg: C.gray })],
  },
  {
    name: 'Note',
    build: () =>
      labelledPoly(
        [
          [0, 0],
          [140, 0],
          [160, 20],
          [160, 90],
          [0, 90],
        ],
        'Note',
        C.yellow,
        80,
        45,
      ),
  },
  {
    name: 'Package',
    build: () => [
      rect(0, 0, 70, 22, { bg: C.orange }),
      rect(0, 22, 180, 100, { bg: C.orange, label: 'package' }),
    ],
  },
  {
    name: 'Component',
    build: () => [
      rect(0, 0, 180, 90, { bg: C.blue, label: 'Component' }),
      rect(150, 10, 20, 12, { bg: C.blue }),
      rect(150, 28, 20, 12, { bg: C.blue }),
    ],
  },
  {
    name: 'Deployment node',
    build: () =>
      labelledPoly(
        [
          [0, 20],
          [20, 0],
          [200, 0],
          [200, 100],
          [180, 120],
          [0, 120],
        ],
        'Node',
        C.gray,
        95,
        65,
      ),
  },
  {
    name: 'State',
    build: () => [
      rect(0, 0, 160, 70, { bg: C.blue, rounded: true, label: 'State' }),
    ],
  },
  {
    name: 'Initial state',
    build: () => [ellipse(0, 0, 30, 30, { bg: C.ink })],
  },
  {
    name: 'Final state',
    build: () => [
      ellipse(0, 0, 36, 36, { bg: C.none }),
      ellipse(7, 7, 22, 22, { bg: C.ink }),
    ],
  },
  { name: 'Fork / join', build: () => [rect(0, 0, 200, 10, { bg: C.ink })] },
  {
    name: 'Object',
    build: () => [rect(0, 0, 180, 70, { bg: C.yellow, label: 'obj : Class' })],
  },
]

const er: Shape[] = [
  {
    name: 'Entity',
    build: () => [rect(0, 0, 160, 70, { bg: C.blue, label: 'Entity' })],
  },
  {
    name: 'Weak entity',
    build: () => [
      rect(0, 0, 170, 80, { bg: C.blue }),
      rect(6, 6, 158, 68, { bg: C.blue, label: 'Weak entity' }),
    ],
  },
  {
    name: 'Relationship',
    build: () => [diamond(0, 0, 160, 100, { bg: C.yellow, label: 'has' })],
  },
  {
    name: 'Identifying relationship',
    build: () => [
      diamond(0, 0, 170, 110, { bg: C.yellow }),
      diamond(12, 8, 146, 94, { bg: C.yellow, label: 'owns' }),
    ],
  },
  {
    name: 'Attribute',
    build: () => [ellipse(0, 0, 140, 60, { bg: C.green, label: 'attribute' })],
  },
  {
    name: 'Key attribute',
    build: () => [
      ellipse(0, 0, 140, 60, { bg: C.green }),
      text(70, 30, 'id'),
      line([55, 42], [85, 42]),
    ],
  },
  {
    name: 'Multivalued attribute',
    build: () => [
      ellipse(0, 0, 150, 70, { bg: C.green }),
      ellipse(6, 6, 138, 58, { bg: C.green, label: 'phones' }),
    ],
  },
  {
    name: 'Derived attribute',
    build: () => [
      ellipse(0, 0, 140, 60, { bg: C.green, dashed: true, label: 'age' }),
    ],
  },
  {
    name: 'Table',
    build: () => [
      rect(0, 0, 200, 36, { bg: C.teal, label: 'users' }),
      rect(0, 36, 200, 120, { bg: C.none }),
      text(100, 56, 'id  PK'),
      text(100, 86, 'email'),
      text(100, 116, 'created_at'),
    ],
  },
]

const network: Shape[] = [
  {
    name: 'Router',
    build: () => [
      ellipse(0, 0, 120, 60, { bg: C.blue }),
      line([30, 30], [90, 30]),
      line([60, 10], [60, 50]),
      text(60, 78, 'Router'),
    ],
  },
  {
    name: 'Switch',
    build: () => [
      rect(0, 0, 160, 50, { bg: C.blue }),
      ...[30, 60, 90, 120].map((x) => rect(x - 8, 30, 16, 10, { bg: C.ink })),
      text(80, 16, 'Switch'),
    ],
  },
  {
    name: 'Network firewall',
    build: () => [
      rect(0, 0, 120, 80, { bg: C.red }),
      line([0, 27], [120, 27]),
      line([0, 54], [120, 54]),
      line([40, 0], [40, 27]),
      line([80, 27], [80, 54]),
      line([40, 54], [40, 80]),
      text(60, 98, 'Firewall'),
    ],
  },
  {
    name: 'Server rack',
    build: () => [
      rect(0, 0, 100, 160, { bg: C.gray }),
      ...[30, 70, 110].map((y) => rect(10, y - 14, 80, 28, { bg: C.none })),
      text(50, 178, 'Rack'),
    ],
  },
  {
    name: 'Laptop',
    build: () => [
      rect(15, 0, 130, 80, { bg: C.blue }),
      poly(
        [
          [0, 80],
          [160, 80],
          [170, 96],
          [-10, 96],
        ],
        { bg: C.gray },
      ),
      text(80, 40, 'Laptop'),
    ],
  },
  {
    name: 'Desktop',
    build: () => [
      rect(0, 0, 150, 95, { bg: C.blue }),
      line([75, 95], [75, 115]),
      line([45, 115], [105, 115]),
      text(75, 48, 'PC'),
    ],
  },
  {
    name: 'Phone',
    build: () => [
      rect(0, 0, 60, 110, { bg: C.blue, rounded: true }),
      ellipse(24, 92, 12, 12, { bg: C.none }),
    ],
  },
  {
    name: 'Wi-Fi access point',
    build: () => [
      rect(0, 40, 120, 30, { bg: C.gray, rounded: true }),
      ...[16, 28, 40].map((r) =>
        poly(arc(60, 30, r, r * 0.6, 210, 330, 6), { open: true }),
      ),
      text(60, 88, 'Access point'),
    ],
  },
  { name: 'Cloud', build: () => cloud(200, 120, 'Cloud', C.cyan) },
  {
    name: 'Modem',
    build: () => [
      rect(0, 20, 140, 40, { bg: C.gray, rounded: true }),
      line([110, 20], [120, 0]),
      ...[20, 36, 52].map((x) => ellipse(x, 36, 8, 8, { bg: C.green })),
      text(70, 78, 'Modem'),
    ],
  },
]

// F-MD-05: marks for screenshots — numbered callouts, highlight boxes, pointer arrows.
const annotations: Shape[] = [
  ...Array.from({ length: 9 }, (_, i) => ({
    name: `Callout ${i + 1}`,
    build: () => [
      {
        ...ellipse(0, 0, 44, 44, {
          bg: '#e03131',
          label: String(i + 1),
          size: 20,
        }),
        strokeColor: '#e03131',
      } as S,
    ],
  })),
  {
    name: 'Highlight box',
    build: () => [
      {
        ...rect(0, 0, 220, 60, { bg: '#ffd43b' }),
        opacity: 40,
        strokeColor: '#f08c00',
      } as S,
    ],
  },
  {
    name: 'Pointer arrow',
    build: () => [
      {
        type: 'arrow',
        x: 0,
        y: 0,
        points: [
          [0, 0],
          [120, -60],
        ],
        ...style(),
        strokeColor: '#e03131',
        strokeWidth: 4,
      } as unknown as S,
    ],
  },
]

// Cloud services (human request, DECISIONS 2026-12-07): our own generic drawings, never vendor
// icons (D3). Each service comes with a generic name and with the AWS, Azure and Google Cloud
// product names as plain text, which is how people label architecture diagrams anyway.
const TILE_W = 200
/** A service tile: a small glyph drawn in a 60×40 box at the top, the name underneath. */
const tile = (glyph: S[], label: string, bg: string): S[] => [
  rect(0, 0, TILE_W, 100, { bg, rounded: true }),
  ...shift(glyph, TILE_W / 2 - 30, 12),
  text(TILE_W / 2, 78, label, 14),
]
const G = {
  vm: [rect(8, 0, 44, 28), line([30, 28], [30, 36]), line([18, 38], [42, 38])],
  fn: [text(30, 20, 'λ', 30)],
  container: [
    rect(6, 4, 48, 32),
    ...[18, 30, 42].map((x) => line([x, 4], [x, 36])),
  ],
  cluster: [
    rect(0, 0, 60, 40, { dashed: true, rounded: true }),
    ...[6, 23, 40].map((x) => rect(x, 12, 14, 16, { bg: C.none })),
  ],
  bucket: [
    poly([
      [8, 4],
      [52, 4],
      [46, 38],
      [14, 38],
    ]),
    ellipse(8, 0, 44, 10),
  ],
  sql: shift(cylinder(40, 40, '', C.none).slice(0, 2), 10, 0),
  nosql: [
    ...shift(cylinder(40, 40, '', C.none).slice(0, 2), 10, 0),
    text(30, 26, '{ }', 12),
  ],
  cache: [text(30, 20, '⚡', 26)],
  queue: [
    rect(0, 10, 60, 22),
    ...[12, 24, 36, 48].map((x) => line([x, 10], [x, 32])),
  ],
  pubsub: [
    ellipse(0, 12, 16, 16, { bg: C.ink }),
    ...[4, 20, 36].map((y) => line([16, 20], [60, y])),
  ],
  cdn: shift(cloud(60, 40, '', C.none).slice(0, 1), 0, 0),
  dns: [
    ellipse(10, 0, 40, 40),
    ellipse(22, 0, 16, 40),
    line([10, 20], [50, 20]),
  ],
  lb: [
    ellipse(0, 8, 30, 24),
    ...[4, 20, 36].map((y) => line([30, 20], [60, y])),
  ],
  gateway: [
    poly([
      [12, 0],
      [48, 0],
      [60, 20],
      [48, 40],
      [12, 40],
      [0, 20],
    ]),
  ],
  identity: [
    ellipse(22, 0, 16, 16),
    poly(arc(30, 40, 18, 18, 180, 360, 8), { open: true }),
  ],
  secret: [
    rect(14, 18, 32, 22),
    poly(arc(30, 18, 10, 12, 180, 360, 8), { open: true }),
  ],
  monitor: [rect(0, 0, 60, 40), line([6, 32], [20, 20], [32, 26], [52, 8])],
  registry: [rect(14, 0, 32, 12), rect(14, 14, 32, 12), rect(14, 28, 32, 12)],
  warehouse: shift(cylinder(60, 40, '', C.none).slice(0, 2), 0, 0),
  vnet: [
    rect(0, 0, 60, 40, { dashed: true, rounded: true }),
    ...[12, 30, 48].map((x) => ellipse(x - 5, 15, 10, 10, { bg: C.ink })),
  ],
} satisfies Record<string, S[]>

/** [glyph, colour, generic name, AWS, Azure, Google Cloud] */
const CLOUD: [S[], string, string, string, string, string][] = [
  [
    G.vm,
    C.blue,
    'Virtual machine',
    'Amazon EC2',
    'Azure Virtual Machines',
    'Compute Engine',
  ],
  [
    G.fn,
    C.orange,
    'Serverless function',
    'AWS Lambda',
    'Azure Functions',
    'Cloud Run functions',
  ],
  [
    G.container,
    C.cyan,
    'Containers',
    'Amazon ECS',
    'Azure Container Apps',
    'Cloud Run',
  ],
  [
    G.cluster,
    C.cyan,
    'Kubernetes cluster',
    'Amazon EKS',
    'Azure Kubernetes Service',
    'Google Kubernetes Engine',
  ],
  [
    G.registry,
    C.cyan,
    'Container registry',
    'Amazon ECR',
    'Azure Container Registry',
    'Artifact Registry',
  ],
  [
    G.bucket,
    C.orange,
    'Object storage',
    'Amazon S3',
    'Azure Blob Storage',
    'Cloud Storage',
  ],
  [
    G.sql,
    C.teal,
    'Managed SQL database',
    'Amazon RDS',
    'Azure SQL Database',
    'Cloud SQL',
  ],
  [
    G.nosql,
    C.green,
    'NoSQL database',
    'Amazon DynamoDB',
    'Azure Cosmos DB',
    'Firestore',
  ],
  [
    G.cache,
    C.red,
    'Cache',
    'Amazon ElastiCache',
    'Azure Cache for Redis',
    'Memorystore',
  ],
  [
    G.warehouse,
    C.violet,
    'Data warehouse',
    'Amazon Redshift',
    'Azure Synapse Analytics',
    'BigQuery',
  ],
  [
    G.queue,
    C.pink,
    'Message queue',
    'Amazon SQS',
    'Azure Service Bus',
    'Cloud Tasks',
  ],
  [G.pubsub, C.pink, 'Pub/sub', 'Amazon SNS', 'Azure Event Grid', 'Pub/Sub'],
  [
    G.lb,
    C.violet,
    'Load balancer',
    'Elastic Load Balancing',
    'Azure Load Balancer',
    'Cloud Load Balancing',
  ],
  [
    G.gateway,
    C.violet,
    'API gateway',
    'Amazon API Gateway',
    'Azure API Management',
    'API Gateway',
  ],
  [G.cdn, C.cyan, 'CDN', 'Amazon CloudFront', 'Azure Front Door', 'Cloud CDN'],
  [G.dns, C.violet, 'DNS', 'Amazon Route 53', 'Azure DNS', 'Cloud DNS'],
  [
    G.vnet,
    C.gray,
    'Virtual network',
    'Amazon VPC',
    'Azure Virtual Network',
    'VPC network',
  ],
  [
    G.identity,
    C.yellow,
    'Identity & access',
    'AWS IAM',
    'Microsoft Entra ID',
    'Cloud IAM',
  ],
  [
    G.secret,
    C.yellow,
    'Secrets',
    'AWS Secrets Manager',
    'Azure Key Vault',
    'Secret Manager',
  ],
  [
    G.monitor,
    C.green,
    'Monitoring',
    'Amazon CloudWatch',
    'Azure Monitor',
    'Cloud Monitoring',
  ],
]
const cloudSet = (column: 2 | 3 | 4 | 5): Shape[] =>
  CLOUD.map((row) => ({
    name: row[column],
    build: () => tile(row[0], row[column], row[1]),
  }))

export const SHAPE_CATEGORIES: Record<string, Shape[]> = {
  Flowchart: flowchart,
  'System design': systemDesign,
  UML: uml,
  'ER / database': er,
  Network: network,
  Annotations: annotations,
  'Cloud services': cloudSet(2),
  'Cloud – AWS': cloudSet(3),
  'Cloud – Azure': cloudSet(4),
  'Cloud – Google Cloud': cloudSet(5),
}

/** Convert a shape to positioned, grouped Excalidraw elements. Needs a browser (text measuring). */
export function buildShape(shape: Shape, id: string): ExcalidrawElement[] {
  const elements = convertToExcalidrawElements(shape.build(), {
    regenerateIds: true,
  }).map((el) => {
    const center = (el.customData as { wbCenter?: Pt } | undefined)?.wbCenter
    if (!center || el.type !== 'text') return el
    return {
      ...el,
      x: center[0] - el.width / 2,
      y: center[1] - el.height / 2,
      customData: undefined,
    }
  })
  if (elements.length < 2) return elements
  return elements.map((el) => ({ ...el, groupIds: [`${BUILTIN_PREFIX}${id}`] }))
}

let cache: LibraryItem[] | undefined

export function builtinLibrary(): LibraryItem[] {
  cache ??= Object.entries(SHAPE_CATEGORIES).flatMap(([category, shapes]) =>
    shapes.map((shape, i) => {
      const id = `${category}-${i}`.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      return {
        id: `${BUILTIN_PREFIX}${id}`,
        status: 'published' as const,
        name: `${category}: ${shape.name}`,
        created: 0,
        elements: buildShape(shape, id),
      }
    }),
  )
  return cache
}

export const shapeCount = () =>
  Object.values(SHAPE_CATEGORIES).reduce((n, s) => n + s.length, 0)
