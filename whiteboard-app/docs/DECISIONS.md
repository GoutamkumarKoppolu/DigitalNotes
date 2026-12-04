# Decisions not in the spec

Newest first. Format: date · decision · why.

## 2026-12-04 · Phase 2 (GitHub sync) implementation decisions
**Auth**
- **PKCE (S256) is used.** GitHub added PKCE support for GitHub Apps in July 2025 (github.blog changelog 2025-07-14).
- Logout revokes the whole authorization (`DELETE /applications/{client_id}/grant`), so GitHub shows no active authorization afterwards (config doc §9.1 step 5). It does this rather than revoking only one token. The browser sends its in-memory access token in the logout body; without one, the function trades the refresh token for one first.
- The browser keeps a non-secret "has connected" flag in IndexedDB, and calls `/api/auth/refresh` only when that flag is set. Someone who never connects therefore makes zero auth requests (EC-09). The access token itself stays in memory (SEC-06).
- Shared server code lives in `server/auth.ts`; `functions/api/auth/*.ts` are thin route files. The middleware is `functions/api/_middleware.ts`, scoped to `/api/*`. A root middleware would also run on every static asset and stamp `Cache-Control: no-store` on them.

**Sync engine**
- No `GET /git/commits/{sha}`. It is not on the GH-16 allowlist, and `GET /git/trees/{commitSha}?recursive=1` already resolves a commit to its tree and returns the tree's own sha (used as `base_tree`).
- Conflicts are pages whose files changed on GitHub since the last sync *and* differ from local. Pages added on another device and missing locally count as conflicts, so they are never silently deleted.
- `preview.svg` thumbnails leave out images: images already live once in `assets/`, and embedding them would double repo size. Fonts are referenced by name (the CSP forbids the font subsetter).
- A workspace opened from GitHub keeps the repo's folder name even if another local workspace uses the same slug, because its sync must write to that folder.
- A public repo is acknowledged once per repo; the acknowledgement is stored locally (`publicAck:owner/repo`).

**Testing the GitHub UI (deviation from 03-TEST-SCENARIOS §8.1 / config doc §9)**
- The spec suggests running MSW inside the app under a build flag. Instead, Playwright routes the browser's `api.github.com` and `/api/auth/*` requests into the same MSW handlers and in-memory fake, which run in the test process (`tests/e2e/github.ts`, using MSW `getResponse`). This keeps the intent (never real GitHub; the mock cannot ship), with three gains:
  - no mock code or service worker in any app build, and no clash with the offline service worker;
  - two-device scenarios simply share one fake;
  - the GH-16 allowlist audit runs on every request.
- The real auth functions still run under Wrangler for SEC-T08 (headers) and SEC-T11 (CSRF checks), with test-only, non-secret bindings in `playwright.config.ts`. Their logic is unit-tested with mocked `fetch` (AUTH-01…08).
- The E2E network guard now fails any test that reaches `api.github.com` or `/api/auth/*` without the GitHub fixture. Browsers log GitHub's expected 404/409/422 responses as console errors; those are exempt.

**Dependabot** ignores TypeScript ≥ 6.1 until typescript-eslint supports it (see the TS 6.0 entry below).

## 2026-12-04 · Phase 1 implementation decisions
**Data and format**
- Assets store `bytes: Uint8Array`, not a `Blob` (spec §8 says Blob). Hashing, zipping and sync all need bytes, and it works in unit tests (fake-indexeddb).
- Pages keep `ocr: Record<sha256, text>` locally, matching `page.json`, instead of a single `ocrText` string.
- The workspace slug is fixed at creation. Renaming a workspace changes its display name only, so its repo folder never moves (page renames still move page folders, per spec).
- A single exported `page.json` carries no images (spec §9.3 forbids image data in JSON). Importing one warns how many images are missing and points to the workspace zip.

**Images (F-MD-01..03, SEC-13)**
- Every image is decoded, re-encoded to WebP (PNG where a browser cannot encode WebP), named by the SHA-256 of the *re-encoded* bytes, then shown. Paste and drop are intercepted before Excalidraw sees them, and Excalidraw's own image tool is replaced by our "Insert image". Original bytes, EXIF included, therefore never reach memory, storage or exports.
- SVGs containing `<foreignObject>` taint the canvas and cannot be re-encoded. They are refused with a plain-language message. Image decoding has a 10 s timeout, so a hostile file cannot hang an import.

**Security and CSP**
- `vite-plugin-pwa` was **dropped**: its `workbox-build` pulls `glob` versions with open advisories (GHSA, moderate), and the fix needs a major bump. It was replaced by a ~40-line service worker (`sw/sw.template.js`) generated at build time. This leaves 0 vulnerabilities.
- `package.json` `overrides` pin patched versions inside Excalidraw's tree: `nanoid` (3.3.20 / 5.1.16), `lodash-es` 4.18.1, `katex` 0.19.1 (same APIs). Remove them once Excalidraw updates.
- Excalidraw appends a CDN (`esm.sh`) as a fallback source for every font. A Vite transform (`noFontCdn` in `vite.config.ts`) removes that fallback, so the app can never try a third-party host. The build fails if the pattern stops matching after an Excalidraw upgrade.
- zod 4 probes `new Function()` for a JIT; this violates `script-src` (no `unsafe-eval`). `z.config({ jitless: true })` turns it off.
- SVG exports use `skipInliningFonts`: Excalidraw's font subsetter needs `eval`, which our CSP forbids. Exported SVG text references fonts by name. Viewers without Excalifont fall back to a system font. PNG exports are unaffected.
- Embeds are disabled (`validateEmbeddable` returns false; CSP `frame-src 'none'`). Imported elements keep `link` only for http(s) URLs. `embeddable`/`iframe` elements are dropped on import.
- `scripts/scan-dist.ts` (SEC-T10) lists every host string in `dist/`. 31 inert third-party hosts (help links, embed allowlists, namespaces) are allowlisted with reasons in `scripts/scan-dist-allowlist.json`. Any new one fails the build.

**Shapes (human request, see entry below)**
- ~120 original shapes ship in Phase 1, ahead of Phase 3, as Excalidraw library items in five categories: Flowchart (22), System design (50), UML (16), ER/database (9), Network (10). The user drags them from the canvas's own Library panel. User-added library items persist locally.

**Tests**
- E2E runs against two local Wrangler servers (HTTP), each with the real auth functions:
  - port 8788 serves `dist/` exactly as deployed. It is used by Chromium, Firefox and perf, and by the exact-header checks (SEC-T08).
  - port 8789 serves `dist-webkit/` for WebKit (`scripts/webkit-dist.ts`). It is identical except that its CSP omits `upgrade-insecure-requests`. WebKit applies that directive even to `http://localhost`, which breaks the page, and Wrangler's local HTTPS server (tried first) stalled chunk downloads under load.
  - Offline (P1-06) runs on Chromium and WebKit. Firefox's emulated offline mode fails navigations before the service worker answers (`NS_ERROR_OFFLINE`).
  - Tablet pen/multi-touch (P3-03) and the perf budget (NF-01) are Chromium only, because they need DevTools-protocol emulation.
  - Tests using the GitHub fake block service workers: Playwright cannot route requests from service-worker-controlled pages in WebKit/Firefox.
  - All limits live in `playwright.config.ts` `testIgnore` or fixture options, never `.skip`.
- NF-01's "no long task > 200 ms" is measured during panning, as the spec words it. A warm-up pan runs first. Zooming is included in the median-frame measurement.
- The axe scan (NF-03) excludes the third-party Excalidraw canvas UI.
- `@axe-core/playwright` is MPL-2.0, but dev-only and named by the spec, like `lightningcss`/`sharp`.
- The console guard allows Chrome's "Permissions policy violation: unload" message, which comes from Excalidraw's own `unload` listener.
- Playwright runs at most 4 workers, with a 15 s expect timeout: each test loads ~6 MB of Excalidraw into a fresh, cache-less browser. Projects run one browser at a time (Chromium → Firefox → WebKit → perf). On one machine, parallel browsers starve each other: Firefox contexts hang on close, and perf needs a quiet CPU. Consequence: if Chromium or Firefox fails, WebKit and perf do not run until it is fixed.

## 2026-12-03 · GitHub is an optional add-on, never required (human decision — major)
- **Decision:** Users can use the full whiteboard (workspaces, pages, drawing, notes, screenshots, import/export) without ever linking GitHub. GitHub is how they *save off-device* (backup, other devices, history) if they choose to.
- **Spec changes (v1.1):** §1.2 vision bullet; new §3 principle 8; §5.7 marked opt-in; §13.1 welcome/top-bar wording; §19 decision row; Phase 1 DoD adds **EC-09**. `03-TEST-SCENARIOS.md`: new **EC-09** ("Never connect GitHub"), added to the Phase 1 gate.
- **Interpretation (flag if wrong):** local autosave to the browser (F-PR-05) stays on, so work survives reloads without GitHub. "Save" here means saving *beyond this browser*. Unconnected users see one calm, dismissible hint per workspace that browser data can be cleared, offering **Export** and **Save to GitHub** equally. There's no nagging, and nothing about GitHub runs or calls out until they click it.
- **Code impact:** GitHub code (auth client, sync, MSW wiring) must be lazy-loaded behind the button. With no connection, the app makes zero requests to `/api/auth/*` or `api.github.com`; EC-09 asserts this from the network log.

## 2026-12-03 · Dependency security and licences
- `npm audit` reported 3 high (GHSA-37g9-w4hg-h9qr, `ws` < 8.22.3 via wrangler → miniflare, which pins `ws@8.21.0`). npm's own fix downgrades wrangler to 3.107 (old). Instead, `package.json` `overrides` pins `ws` to `8.23.1` (same major, patched). Result: **0 vulnerabilities**. Remove the override once miniflare updates.
- Licence scan of the whole lockfile: every **direct** dependency is MIT/Apache-2.0/BSD/ISC. Three **transitive dev-only** packages have other licences, and none of them ship in `dist/`: `lightningcss` (MPL-2.0, via Vite), `sharp` binaries (LGPL-3.0, via Wrangler/miniflare), `@csstools/*` (MIT-0, via jsdom). Accepted, because they are build and test tools only. If any of them ever enters the browser bundle, that is a stop-and-ask.

## 2026-12-03 · Expanded shape and system-design library (human request)
- **Decision:** The human asked for "as many shapes as possible and as many system design components as possible" (load balancers, databases, everything). This widens **F-DG-02** (flowchart set) beyond the six listed shapes, and widens **F-DG-05** (system design) plus **F-DG-06** (UML / ER / network). F-DG-06 moves from **C** to **S**.
- **Scheduling:** The library is built right after the Phase 1 canvas exists, because it needs Excalidraw. The expanded flowchart set ships in Phase 1. The system-design, UML, ER and network catalogue comes in Phase 3, and may start earlier if the human asks.
- **Limit kept:** Official AWS/GCP/Azure icon sets stay out until their licences are checked (open decision **D3**). Components are drawn as original, generic Excalidraw shapes.

## 2026-12-03 · TypeScript pinned to 6.0.x, not 7.x
- The Vite template now ships TypeScript 7, but `typescript-eslint` 8.74 supports `typescript >=4.8.4 <6.1.0`. The spec requires ESLint, so TS is pinned to `6.0.3`. Revisit when typescript-eslint supports TS 7.

## 2026-12-03 · App lives in `DigitalNotes/whiteboard-app/`
- The git repository root is `DigitalNotes/`, and the specs were in `whiteboard-app/`. The app is scaffolded there, and the specs are moved to `whiteboard-app/docs/` (spec §0.3). CI and Dependabot live at the repo root, under `.github/`, and point at `whiteboard-app/`. If the app gets its own repo later, move `.github/` and drop `working-directory`.

## 2026-12-03 · ESLint, not oxlint
- The current Vite template defaults to oxlint. The spec (§6) says ESLint + Prettier, so ESLint is used.

## 2026-12-03 · `typecheck` = `tsc -b`
- The tsconfigs already set `noEmit: true`, so `tsc -b --noEmit` (the spec's suggested script) would be redundant.

## 2026-12-03 · E2E preview served over HTTPS
- WebKit applies the CSP's `upgrade-insecure-requests` even on `http://localhost`, so it rewrote the app's own script URLs to `https://`, which broke the page. Rather than weaken the production CSP, `npm run preview` runs `wrangler pages dev --local-protocol https`, and Playwright uses `https://localhost:8788` with `ignoreHTTPSErrors` (Wrangler's self-signed certificate). Tests now run under the same scheme as production.
