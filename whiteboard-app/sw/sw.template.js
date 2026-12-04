// Offline support (F-PR-04). Generated at build time by vite.config.ts, which fills in the
// build's file list and a version hash below.
const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const RUNTIME = 'runtime-' + VERSION

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== VERSION && k !== RUNTIME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    event.request.method !== 'GET' ||
    url.protocol !== self.location.protocol || // e.g. blob: downloads report our origin too
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  )
    return
  if (event.request.mode === 'navigate') {
    // Network first so updates arrive; the cached shell when offline.
    event.respondWith(
      fetch(event.request).catch(
        async () => (await caches.match('/')) ?? Response.error(),
      ),
    )
    return
  }
  event.respondWith(
    (async () => {
      // A reload can abort any of this mid-way; answer with a plain network error rather than
      // leaving a rejected promise behind.
      try {
        const hit = await caches.match(event.request)
        if (hit) return hit
        const res = await fetch(event.request)
        // Fonts and other on-demand files are cached the first time they are used.
        if (res.ok) {
          const copy = res.clone()
          caches
            .open(RUNTIME)
            .then((c) => c.put(event.request, copy))
            .catch(() => undefined)
        }
        return res
      } catch {
        return Response.error()
      }
    })(),
  )
})
