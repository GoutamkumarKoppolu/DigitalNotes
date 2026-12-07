import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform'

// F-WS-07 / F-DG-08: starting layouts for a new page. Plain Excalidraw skeletons, so every
// part stays editable. Bound arrows are normalised by addSkeletons (canvas/api.ts).

type S = ExcalidrawElementSkeleton

const base = {
  strokeColor: '#1e1e1e',
  fillStyle: 'solid' as const,
  roughness: 0,
  strokeWidth: 2,
}
const box = (
  id: string,
  x: number,
  y: number,
  text: string,
  bg = '#a5d8ff',
  w = 180,
  h = 70,
): S =>
  ({
    id,
    type: 'rectangle',
    x,
    y,
    width: w,
    height: h,
    backgroundColor: bg,
    ...base,
    label: { text },
  }) as S
const shape = (
  id: string,
  type: 'ellipse' | 'diamond',
  x: number,
  y: number,
  text: string,
  bg: string,
  w = 180,
  h = 80,
): S =>
  ({
    id,
    type,
    x,
    y,
    width: w,
    height: h,
    backgroundColor: bg,
    ...base,
    label: { text },
  }) as S
const arrow = (from: string, to: string, x: number, y: number): S =>
  ({ type: 'arrow', x, y, ...base, start: { id: from }, end: { id: to } }) as S
const text = (x: number, y: number, value: string, fontSize = 20): S =>
  ({ type: 'text', x, y, text: value, fontSize }) as S
const area = (
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  bg = 'transparent',
): S[] => [
  {
    type: 'rectangle',
    x,
    y,
    width: w,
    height: h,
    backgroundColor: bg,
    ...base,
    strokeStyle: 'dashed',
  } as S,
  text(x + 12, y + 10, title, 22),
]

export const TEMPLATES: { id: string; name: string; build: () => S[] }[] = [
  { id: 'blank', name: 'Blank', build: () => [] },
  {
    id: 'flowchart',
    name: 'Flowchart',
    build: () => [
      box('start', 0, 0, 'Start', '#b2f2bb'),
      box('step', 0, 140, 'Do something'),
      shape('check', 'diamond', 0, 280, 'OK?', '#ffec99', 180, 110),
      box('fix', 280, 300, 'Fix it', '#ffc9c9'),
      box('end', 0, 470, 'End', '#b2f2bb'),
      arrow('start', 'step', 90, 70),
      arrow('step', 'check', 90, 210),
      arrow('check', 'end', 90, 390),
      arrow('check', 'fix', 180, 335),
    ],
  },
  {
    id: 'system-design',
    name: 'System design',
    build: () => [
      box('client', 0, 120, 'Client', '#a5d8ff'),
      shape('lb', 'ellipse', 260, 115, 'Load balancer', '#d0bfff'),
      box('svc', 520, 40, 'Service A', '#b2f2bb'),
      box('svc2', 520, 200, 'Service B', '#b2f2bb'),
      box('cache', 800, 40, 'Cache', '#ffc9c9'),
      box('db', 800, 200, 'Database', '#96f2d7'),
      box('queue', 520, 360, 'Queue', '#ffec99'),
      arrow('client', 'lb', 180, 155),
      arrow('lb', 'svc', 440, 140),
      arrow('lb', 'svc2', 440, 170),
      arrow('svc', 'cache', 700, 75),
      arrow('svc2', 'db', 700, 235),
      arrow('svc2', 'queue', 610, 270),
    ],
  },
  {
    id: 'sequence',
    name: 'Sequence diagram',
    build: () => {
      const actors = ['Client', 'API', 'Database']
      const out: S[] = []
      actors.forEach((a, i) => {
        out.push(box(`a${i}`, i * 260, 0, a, '#a5d8ff', 160, 50))
        out.push({
          type: 'line',
          x: i * 260 + 80,
          y: 50,
          points: [
            [0, 0],
            [0, 380],
          ],
          ...base,
          strokeStyle: 'dashed',
        } as never)
      })
      const msg = (from: number, to: number, y: number, label: string) =>
        ({
          type: 'arrow',
          x: from * 260 + 80,
          y,
          points: [
            [0, 0],
            [(to - from) * 260, 0],
          ],
          ...base,
          label: { text: label },
        }) as never
      out.push(
        msg(0, 1, 110, 'request'),
        msg(1, 2, 180, 'query'),
        msg(2, 1, 250, 'rows'),
        msg(1, 0, 320, 'response'),
      )
      return out
    },
  },
  {
    id: 'mind-map',
    name: 'Mind map',
    build: () => {
      const out: S[] = [
        shape('core', 'ellipse', 300, 220, 'Main idea', '#ffec99', 200, 90),
      ]
      const spots: [number, number][] = [
        [0, 0],
        [600, 0],
        [0, 440],
        [600, 440],
        [-60, 220],
        [660, 220],
      ]
      spots.forEach(([x, y], i) => {
        out.push(box(`b${i}`, x, y, `Idea ${i + 1}`, '#d0bfff', 160, 60))
        out.push(arrow('core', `b${i}`, 400, 265))
      })
      return out
    },
  },
  {
    id: 'kanban',
    name: 'Kanban board',
    build: () =>
      ['To do', 'Doing', 'Done'].flatMap((title, i) => [
        ...area(i * 300, 0, 280, 520, title),
        box(
          `k${i}`,
          i * 300 + 20,
          60,
          i === 0 ? 'First task' : i === 1 ? 'In progress' : 'Finished',
          '#ffec99',
          240,
          70,
        ),
      ]),
  },
  {
    id: 'retro',
    name: 'Retrospective',
    build: () =>
      [
        ['Went well', '#b2f2bb'],
        ['To improve', '#ffc9c9'],
        ['Action items', '#a5d8ff'],
      ].flatMap(([title, bg], i) => [
        ...area(i * 320, 0, 300, 480, title),
        box(`r${i}`, i * 320 + 20, 60, 'Note', bg, 260, 90),
      ]),
  },
  {
    id: 'cornell',
    name: 'Cornell notes',
    build: () => [
      text(0, -50, 'Topic:', 26),
      ...area(0, 0, 260, 560, 'Cues / questions'),
      ...area(270, 0, 620, 560, 'Notes'),
      ...area(0, 570, 890, 180, 'Summary'),
    ],
  },
  {
    id: 'study-plan',
    name: 'Study plan',
    build: () => {
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      return [
        text(0, -50, 'This week', 26),
        ...days.flatMap((d, i) => [
          ...area(i * 170, 0, 160, 300, d),
          box(`s${i}`, i * 170 + 10, 50, 'Topic', '#e9ecef', 140, 60),
        ]),
        ...area(0, 320, 1180, 160, 'Goals'),
      ]
    },
  },
]
