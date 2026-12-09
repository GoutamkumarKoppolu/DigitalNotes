# Decisions not in the spec

Newest first. Format: date · decision · why.

## 2026-12-07 · "Open in InkVault" README links; workspace name optional (human requests)
- **README links:** each synced workspace README starts with **Open in InkVault**, linking to `<origin>/?repo=owner/name&workspace=slug`. When InkVault creates the repo's root README, that README links to `?repo=owner/name`. An existing README is never modified (GH-15). The origin is the site the user syncs from, so links follow the deployment.
- **Opening a link:** the query string is untrusted, so `parseOpenLink` accepts only GitHub-valid owner and repo names and our slug format, and rejects everything else (unit-tested).
  - The target is saved in settings so it survives the GitHub login round trip, and is removed from the address bar.
  - The Open dialog goes straight to that repo and workspace, through the normal validated download path.
  - If the app has no access to the repo, the dialog says so and offers "Manage repo access" and "Try again", keeping the target. If the workspace is gone or renamed, the dialog lists what the repo contains.
  - Nothing is written to GitHub.
- **Optional workspace name:** the welcome screen and the New workspace dialog no longer require a name; the default is "Untitled workspace". Before the first save to GitHub, the sync dialog offers once to name it, since the name becomes the repo folder. "Skip" is remembered per workspace.
- **Slug rule changed:** a workspace's slug now follows its name until the first sync, then stays fixed. This replaces "fixed at creation". The reason for fixing it, not moving folders users browse, only applies once something is in the repo.

## 2026-12-07 · UI revamp: guidance on every control (human request)
- **Goal (human):** people should not have to learn anything new. Every top-bar and sidebar control has an icon, a label when there is room, and a tooltip saying what it does and its shortcut. The tooltip text is also the control's accessible description. Menu items show a one-line description of what they produce.
- **Empty pages** use Excalidraw's own welcome screen: hints pointing at the toolbar, menu and help, plus starting points (template, shape library, image, help). It disappears once something is drawn.
- **Templates** show a live preview (exported SVG in an `<img>`) and a one-line description before you pick one.
- **Help (`?`)** is now "Help & keyboard shortcuts": a short "How to…" guide to every feature, then the shortcuts.
- **Every dialog has a close button** in its header (bug: the GitHub repo-picker step had no way out except Esc). The duplicate footer "Close" buttons are gone.
- **Library selection bug:** the app's global button style also applied to Excalidraw's own buttons and blew up the library item's selection checkbox. App styles are now limited to controls outside `.excalidraw`, via `:where(...):not(:where(.excalidraw *))`.
- **Sidebar:** collapsible on desktop, and a slide-over drawer under 900 px. On phones the top-bar buttons wrap instead of scrolling off-screen. Labels collapse to icons when the top bar is narrow (container query).
- **Sticky note** has no top-bar button any more (human decision). It is still in the command palette (Ctrl+K → "sticky"), so P1-04 keeps working.
- **Design tokens** cover colour, radius and shadow for light and dark. Icons are inline SVG from Lucide (ISC; notice in `src/app/ui/icons.tsx`). There are no new dependencies and no new network destinations.

## 2026-12-07 · App name InkVault, MIT licence (human decisions D1 and licence)
- **D1:** the app is called **InkVault**: `APP_NAME = "InkVault"`, `APP_ID = "inkvault"` (the marker `app` field in synced repos). It was changed before anyone synced, so no repo has the old id. Internal names stay as they are: the IndexedDB name, the `.whiteboard/` folder in repos (part of the file format) and the `whiteboard-app/` source folder.
- **Licence:** MIT, copyright Goutam Kumar Koppolu (`LICENSE` at the repo root).
- **D2** (domain): start on `*.pages.dev`. **D5** (PAT mode): not built for v1 (recommended; not yet confirmed by the human).

## 2026-12-04 · Phase 5 (hardening) implementation decisions
- **Secret warning (SEC-18)** checks notes and live canvas text against a short list of well-known token shapes: AWS key ids, GitHub tokens and fine-grained PATs, `sk-` API keys, Slack, Google API keys, and PEM private keys. It is a warning in the sync preview, listing the pages; the user can cancel or push. It is deliberately not a full secret scanner.
- **Storage full (NF-05):** a failed save no longer throws. The save indicator shows "Not saved", the scene and notes stay in memory, and the next change retries. A banner offers "Download this page" (an `.excalidraw` from the in-memory scene, so nothing unsaved is lost), "Export workspace (.zip)" and "Save to GitHub". The last two read stored data, and the banner says so.
- **Privacy page** is a dialog with the spec §12 text, opened from the welcome screen, More → Privacy and the palette. Its source link comes from `VITE_SOURCE_URL` (default: this GitHub repo).
- **SEC-T01 / SEC-T16:** `docs/github-app-permissions.json` records the GitHub App settings. `npm run check:ci` (part of `verify`) fails when a workflow `uses:` line is not pinned to a 40-hex SHA, or when the manifest asks for more than Contents RW + Metadata R.
- **No-server PAT mode (F-GH-14)** is open decision D5, so it is not built.
- **User README and CONTRIBUTING** are at the repo root, where GitHub shows them.
- **Security review fixes (spec §11):**
  - **Public-repo check (SEC-14)** now runs in the sync plan, not only when a repo is picked. It reads `GET /repos/{o}/{r}` fresh each time.
  - **Revoke failures (SEC-15):** logout returns `502 {error: "revoke_failed"}` (cookie still cleared) when GitHub doesn't confirm the revoke. A 404 counts as revoked, because the grant is already gone.
  - **Tree reads (SEC-03, SEC-08):** `readTree` always walks level by level (never `?recursive=1`), entering only `.whiteboard/` and `workspaces/`. It refuses before downloading when a file or the total exceeds `ZIP_LIMITS`.
  - **Token refresh:** concurrent `getToken` calls share one refresh.
  - **Markdown images:** an image in Markdown notes renders as `[image: alt] (url)` text unless it is `data:` or `blob:`.
  - **Mock builds:** the mock-build guard now fails on any Cloudflare Pages build (`CF_PAGES`), stricter than config doc §9's main-only rule, because preview deploys are public too.
- **Storage-full banner** follows a sticky `saveFailed` flag in the store. A failed save sets it, and only a successful save clears it. Retries pass through "saving", and a banner tied to the live save state disappeared under the user's click.
- **Slides jump, not glide:** presentation fits each slide without animation. An easing scroll still running when Esc was pressed overwrote the restored view (flaky P2-08 under load).
- **Slides refit on resize:** presentation refits whenever Excalidraw's canvas size changes (it can pick up a new size after the window's `resize` event). Entering full screen resizes the canvas after the first fit (CI, Linux WebKit).
- **Esc restores the centre and zoom**, not the raw scroll position, and restores again if the canvas resizes within 1.5 s. Leaving full screen and showing the sidebar change the canvas size after Esc, so a raw scroll position landed somewhere else.
- **Presentation and full screen:** a presentation also ends on `fullscreenchange` to non-full-screen, because browsers consume Esc to leave full screen without passing the key to the page.

## 2026-12-04 · Phase 4 (history and presentation) implementation decisions
- **Page links (F-WS-05)** are stored on the element as the app-relative URL `/?page=<uuid>`. Excalidraw treats it as a local link, and our `onLinkOpen` opens the page in place. Saving records them in `page.json` `links`. Imports keep links only if they are http(s) or this exact page-link form. Backlinks are shown above the notes. As in Excalidraw generally, the link icon works on unselected shapes.
- **Laser pointer (F-CV-09)** is Excalidraw's own (K, or the palette). Its strokes are not scene elements, so they are never saved (tested).
- **Presentation (F-PR-01)**: frames sorted by name with numeric collation; zen and view mode; sidebar, toolbar and notes hidden; full screen requested where allowed. Each slide is refitted once the layout settles. Esc restores the exact previous scroll and zoom.
- **History (F-GH-12)** uses the allowlisted `GET /repos/{o}/{r}/commits?path=workspaces/...` and reads a page at a commit via its tree and blobs. Previews and comparisons render as SVG inside `<img>`, so nothing from a remote file can run. Restore is local only; the next sync shows it as a change (P3-09).
- **Visual diff (F-GH-13)** compares element by element, ignoring bookkeeping fields (version, nonce, seed, index, updated). It treats `null`, a missing field and `[]` as equal, because Excalidraw writes them interchangeably. Only-position changes count as moved; anything else counts as edited.
- **Testing:** locally, Playwright-Firefox runs the NF-04 smoke set plus security and privacy specs. CI (Linux) runs the full suite on Firefox. On Windows, Firefox contexts hang under the full suite (DECISIONS: E2E). WebKit runs offline tests too, now that it is served over HTTP. Local workers went 4 → 3.

## 2026-12-04 · Phase 3 (productivity) implementation decisions
- **Mermaid (F-DG-03)** uses Excalidraw's built-in Mermaid → diagram dialog (its `ttd` dialog in Mermaid-only mode); no extra dependency. Excalidraw renders the preview once Mermaid has loaded; "Insert" before that inserts nothing (its behaviour).
- **Auto-layout (F-DG-04)** uses `@dagrejs/dagre` (MIT), because `elkjs` is EPL-2.0/GPL. Groups move as one, labels follow their containers, and connectors keep their bindings and are re-routed straight. Changes are applied with Excalidraw's `newElementWith`, so versions bump: a plain object copy is invisible to Excalidraw's undo history and to our autosave (found by P2-05).
- **Crop (F-MD-04)** is Excalidraw 0.18's native image crop (double-click an image). **Annotations (F-MD-05)** are a new "Annotations" shape category: numbered callouts 1–9, a highlight box, a pointer arrow.
- **Redaction (F-MD-06)** paints over the region in the stored image, re-encodes it as a new asset, points the element at it, removes the old image's OCR text (it may contain what was hidden), saves, and deletes the original asset. Undo history is cleared at that moment, which is stricter than spec P1-09 ("undo allowed only before save"): with ~0.4 s autosave there is no useful window, and undo would otherwise point at deleted pixels. The UI says it is permanent.
- **OCR (F-MD-07)** uses `tesseract.js` (Apache-2.0) with `@tesseract.js-data/eng` (MIT). Its worker, three WebAssembly cores (~12 MB) and English data (~11 MB) are copied to `/ocr` at build and passed as explicit paths, so it never touches its CDN. Its default CDN strings stay in the bundle, allowlisted in `scan-dist` and blocked by the CSP. OCR runs automatically for newly added images, in a queue with progress and Cancel (EC-08). The service worker caches the OCR files on first use rather than precaching ~23 MB.
- **PDF export (F-IO-04)** uses a ~60-line PDF writer (one JPEG per page, page sized to the image), not a library. Empty pages are skipped. There is no text layer.
- **Command palette (F-PR-02)** takes **Ctrl/Cmd+K**, which in Excalidraw is "add link to element"; that remains available from Excalidraw's context menu. Every built-in shape is a palette command ("Insert Load balancer (System design)").
- **Tags (F-WS-04)** are lowercase, `#`-less, at most 20 per page. Filtering hides rows rather than reordering, and drag-reorder is off while a filter is active.
- **Bug fix (data loss):** an edit made within the 0.4 s autosave window before switching pages was lost. On unmount, the canvas read the scene back from Excalidraw after Excalidraw had torn it down. It now saves from the latest `onChange` snapshot (`tests/e2e/autosave.spec.ts`).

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

## 2026-12-07 · Giving repo access returns to the app by itself (human request)
- **Problem:** "Manage repo access" and "Create new repo" opened GitHub in new tabs. After creating a repo or picking repos there, the user had to go back to the old tab and click Refresh.
- **Not possible:** showing GitHub in an iframe. GitHub sends `X-Frame-Options: deny` (anti-clickjacking).
- **Decision:**
  - **Give InkVault access** opens GitHub's repo-access page in the same tab. The GitHub App's **Setup URL** with **Redirect on update** sends the user back. GitHub documents that an update includes adding or removing a repo. The dialog that sent them reopens.
  - If exactly one usable repo was added, it goes straight to the push preview. The app still never pushes without a click.
  - "Create new repo" still opens a new tab, because GitHub does not redirect after creating a repo. It now opens GitHub's form filled in (`name`, `visibility=private`, `owner=@me`).
  - Coming back to the tab refreshes the repo list (window `focus`). The Refresh button is removed.
- **Security:** The `installation_id` GitHub adds is forgeable (GitHub docs), so it is only stripped from the URL and never used. Repos always come from the API with the user's token. No new network destinations.
- **Settings change:** "Request user authorization (OAuth) during installation" is now **Off**. With it on, GitHub locks the Setup URL and sends installs to the login callback without our `state`. The callback rightly refuses that (AUTH-02), so the user saw "GitHub didn't connect".
- **Skipped:** creating repos from the app. That needs the GitHub "Administration" permission, which is too broad (spec §11 least privilege).

## 2026-12-07 · Repo-access return works with either GitHub App setting; clearer sign-in errors (human report)
- **Report:** after giving repo access, the user saw "GitHub didn't connect".
  - Cause: while "Request user authorization (OAuth) during installation" is still on, GitHub sends the user to `/api/auth/callback` (with `code`, `installation_id` and `setup_action`) instead of the Setup URL.
  - There is no `state` of ours, so the callback correctly refused it (AUTH-02).
- **Decision:** when the state check fails but the request carries a numeric `installation_id` and `setup_action` of `install` or `update`, the callback redirects to `/?installation_id=…&setup_action=…`. The app's normal return handling then reopens the dialog.
  - **The code is never exchanged.** No login was started, so the state, PKCE and secret checks are unchanged, and no token is created.
  - Only those two validated values are passed on. Turning the GitHub App option off (config doc) is still recommended.
- **Errors:** the toast now says which failure happened (took too long or another tab, cancelled, GitHub unreachable, GitHub refused, or the site's GitHub settings incomplete). Before, there was one generic message.
- **Guidance:** the Save dialog's repo step shows two guides, "Use a repo you already have" and "Create a new repo". The second ticks off its steps: the GitHub tab opened, then you came back to this tab. The Connect step lists what happens next.

## 2026-12-07 · Community libraries, cloud-services shapes and a Mermaid cheat sheet (human request)
- **Problem:** The Library panel's "Browse libraries" opened libraries.excalidraw.com in a new tab. Its "add to app" step makes Excalidraw download the library from that site. That host is not allowed (spec §0.2 rule 2, CSP `connect-src`), so adding a library could never work.
- **Decision: bundle the libraries.** Libraries from `excalidraw/excalidraw-libraries` (MIT) are copied, at a pinned commit, to `public/libraries/` by `npm run libraries` (dev-time only). The app fetches them from its own origin, one file at a time, only when the user adds one. "Browse libraries" now opens our **Community libraries** window instead of the external site. Each card shows a "Community" badge and the library's authors. They are not precached for offline use; an added library is saved with the user's library.
- **What is included:** only the 28 system-design and flowchart sets (architecture, cloud patterns, databases, queues, networks, C4, UML, BPMN, data flow, event storming, flowchart symbols). The human asked for "only those useful for system design and flowcharts".
- **What is never included (human chose "skip logo sets", D3):** Company or product logo and icon sets (AWS, Azure, GCP, Microsoft, Oracle, Kubernetes, HashiCorp, Atlassian, "IT/Software/Technology logos"…) and third-party characters or artwork. Any item named "logo" inside a kept library is dropped too.
  - The list is an explicit allowlist (`scripts/community-libraries.json`), keyed by upstream path. Newer upstream entries have no id. New upstream libraries are never included without review.
- **Cleaning:** Images, embeds, links and custom data are removed from every element. Web addresses are removed from descriptions. Item ids are prefixed `c-<library>-`, so libraries never clash and the window can show which ones are added. `scripts/scan-dist.ts` is unchanged and still passes.
- **Cloud services (our own set):** 20 generic service drawings (VM, functions, containers, Kubernetes, object storage, SQL/NoSQL, cache, warehouse, queue, pub/sub, load balancer, API gateway, CDN, DNS, VNet, IAM, secrets, monitoring…). Each comes in four Library groups: generic names, then AWS, Azure and Google Cloud product names as plain text. No vendor artwork (D3).
- **Mermaid cheat sheet:** examples checked in the browser. Only flowcharts and sequence diagrams become editable shapes with Excalidraw 0.18 (`@excalidraw/mermaid-to-excalidraw` 2.2.2 with Mermaid 11). Class, ER and state diagrams fail its conversion (for example "DOM Node with id classId-… not found"), as do flowcharts with subgraphs, and come in as a picture. Excalidraw's own dialog text says class diagrams work, but they do not. The cheat sheet says so, and lists class, ER, state, pie, Gantt, mind map and timeline under "come in as a picture". It also has the flowchart shape, connection and direction syntax.
  - **Try it** opens Excalidraw's Mermaid dialog with the example filled in, through its `mermaid-to-excalidraw` localStorage key. That is an internal of Excalidraw 0.18; the E2E test inserts every example and fails if it changes.
- **Size:** 4.9 MB of library files in the repo and on Pages. Each user downloads only what they add.

## 2026-12-07 · Shapes tab: built-in shapes with names, grouped (human request)
- **Problem:** Excalidraw's Library panel shows items as unnamed thumbnails, in only two sections ("Personal" and "Excalidraw Library"). Built-in shapes were hard to tell apart.
- **Decision:** a **Shapes** tab is added to the board's default sidebar (Excalidraw's `DefaultSidebar.TabTriggers` and `Sidebar.Tab`).
  - Every built-in shape is shown with a preview and its name.
  - The sections are Flowchart, Clients & devices, Networking & edge, Compute & services, Databases & storage, Messaging & events, Integrations, Observability, UML, ER diagrams, Annotations, and Cloud services. The AWS, Azure and Google Cloud name sets start collapsed.
  - A search box covers every section.
  - Click adds a shape. Dragging uses Excalidraw's own library drag data (`application/vnd.excalidrawlib+json`), so the drop works like the Library panel.
- **Library tab:** it now holds only the user's own items and added community libraries.
- **Unchanged:** shape ids and catalogue names (`shapes.ts`), so saved boards and the command palette are unaffected. The grouping is display-only (`shapeSections.ts`); a unit test checks every shape appears exactly once.

## 2026-12-09 · Top bar GitHub buttons follow the connection; one boards repo opens directly (human request)
- **Top bar:** signed out, it shows only **Connect GitHub**. Signed in, it shows **Save to GitHub** and **Disconnect GitHub**. Before, it always showed Save to GitHub, and Disconnect was only inside the Save dialog, on two of its screens.
  - Connect goes straight to GitHub's sign-in (spec §10 step 1) and returns to the Save dialog, as the dialog's own Connect does. `Ctrl+Shift+S`, the command palette and the sidebar's "Save to GitHub" still open the Save dialog when signed out; it starts with its Connect step.
  - Disconnect asks first, then revokes and shows the uninstall link (F-GH-10, SEC-15). The message is shared with the Save dialog (`DisconnectedMessage`).
  - The state comes from the stored "has connected" flag, which `auth.ts` mirrors into the app store. The store reads the flag itself at start-up, so GitHub code is still loaded only when needed (spec §3 principle 8). An expired sign-in (401 on refresh) flips the buttons back to Connect.
  - Not done: other tabs learn about a disconnect only after a reload.
- **Open from GitHub:** when exactly one granted repo holds InkVault boards, the repo list is skipped and its workspaces are shown, headed "Workspaces in owner/repo". A "Give InkVault access" button on that screen is the way to reach another repo. Workspaces are still fetched one at a time, when clicked, and kept in the browser (the human chose this over viewing straight from GitHub without a local copy).
