// How the Shapes panel groups the built-in shapes (human request: named shapes, grouped as
// network components, databases, …). Library ids and names stay as they are in shapes.ts, so
// saved boards, the command palette and earlier library items are unaffected. Keys are
// "<category>: <shape name>", the library item's name.

export interface Section {
  title: string
  /** Collapsed until the user opens it (the provider-named cloud sets repeat the generic one). */
  collapsed?: boolean
  names: string[]
}

const sd = (...names: string[]) => names.map((n) => `System design: ${n}`)
const net = (...names: string[]) => names.map((n) => `Network: ${n}`)

/** Explicit sections; every other category becomes a section of its own, in catalogue order. */
export const SECTIONS: Section[] = [
  {
    title: 'Clients & devices',
    names: [
      ...sd('User', 'Client (browser)', 'Mobile app', 'Desktop app'),
      ...sd('IoT device'),
      ...net('Laptop', 'Desktop', 'Phone'),
    ],
  },
  {
    title: 'Networking & edge',
    names: [
      ...sd('Internet', 'DNS', 'CDN', 'Firewall / WAF', 'Load balancer'),
      ...sd('API gateway', 'Reverse proxy', 'Rate limiter'),
      ...sd('Region / VPC boundary', 'Availability zone'),
      ...net('Router', 'Switch', 'Network firewall', 'Wi-Fi access point'),
      ...net('Modem', 'Cloud'),
    ],
  },
  {
    title: 'Compute & services',
    names: [
      ...sd('Service', 'Microservices', 'Server', 'Serverless function'),
      ...sd('Container', 'Kubernetes cluster', 'Worker', 'Scheduler / cron'),
      ...sd('Auth / identity', 'Secrets vault', 'Config service', 'ML model'),
      ...net('Server rack'),
    ],
  },
  {
    title: 'Databases & storage',
    names: sd(
      'Database (SQL)',
      'NoSQL database',
      'Read replica',
      'Sharded database',
      'Cache',
      'Search index',
      'Data warehouse',
      'Data lake',
      'Object storage',
      'File storage',
    ),
  },
  {
    title: 'Messaging & events',
    names: sd(
      'Message queue',
      'Pub/Sub topic',
      'Event stream',
      'Notification service',
    ),
  },
  {
    title: 'Integrations',
    names: sd('Third-party API', 'Payment gateway', 'Webhook', 'Email / SMS'),
  },
  {
    title: 'Observability',
    names: sd('Monitoring / metrics', 'Logging', 'Tracing', 'Analytics'),
  },
]

/** Category titles shown in the panel when they differ from the catalogue's. */
export const CATEGORY_TITLES: Record<string, Section['title']> = {
  'ER / database': 'ER diagrams',
  'Cloud services': 'Cloud services (generic names)',
  'Cloud – AWS': 'Cloud services – AWS names',
  'Cloud – Azure': 'Cloud services – Azure names',
  'Cloud – Google Cloud': 'Cloud services – Google Cloud names',
}
export const COLLAPSED_CATEGORIES = new Set([
  'Cloud – AWS',
  'Cloud – Azure',
  'Cloud – Google Cloud',
])

/** Order of the panel: Flowchart first, then the explicit sections, then the rest. */
export function panelSections(
  items: { id: string; name?: string }[],
): (Section & { ids: string[] })[] {
  const byName = new Map(items.map((i) => [i.name ?? '', i.id]))
  const placed = new Set(SECTIONS.flatMap((s) => s.names))
  const categories = [
    ...new Set(items.map((i) => (i.name ?? '').split(': ')[0])),
  ]
  const rest = (category: string) => ({
    title: CATEGORY_TITLES[category] ?? category,
    collapsed: COLLAPSED_CATEGORIES.has(category),
    names: items
      .map((i) => i.name ?? '')
      .filter((n) => n.split(': ')[0] === category && !placed.has(n)),
  })
  const [first, ...others] = categories
  return [
    rest(first),
    ...SECTIONS,
    ...others.map(rest).filter((s) => s.names.length),
  ].map((s) => ({
    ...s,
    ids: s.names.flatMap((n) => byName.get(n) ?? []),
  }))
}
