# Whiteboard App — Personas, Test Scenarios and Self-Verification

> **Companion files:** `01-PROJECT-SPEC.md` (features `F-*`, security `SEC-*`, phases) · `02-CONFIG-AND-DEPLOYMENT.md` (scripts, CI, auth functions).
>
> **Goal of this file:** an agent can build *and prove* each feature works for real users without a human checking every detail. Every scenario has an ID, the features it covers, steps, expected results and the test level. The phase DoDs in the spec reference these IDs.

---

## 1. How agents use this file (the verification loop)

For every task:
1. **Find the scenarios** that cover the feature (search this file for the `F-*` ID). If none exists, add one here first (same format) and note it in `docs/DECISIONS.md`.
2. **Write the test first** and watch it fail (Karpathy principle 4: goal-driven execution).
3. **Implement** the minimum to make it pass (principles 2 and 3).
4. Run `npm run verify`.
5. **If red:** read the failure, fix the *root cause* in app code.
   - Don't change a test's expected result unless the spec says otherwise. If the test is wrong, fix the spec first and record why in `docs/DECISIONS.md`.
   - Never commit `.skip`, `.only`, `test.fixme`, retries > 1, or lowered coverage thresholds to get green.
6. **Stuck rule:** after **3** failed attempts on the same failure, stop. Write the blocker in `docs/PROGRESS.md` (what failed, what you tried, your best guess) and ask the human.
7. Update `docs/TEST-REPORT.md` (template in section 10) with the scenario IDs now passing.

**Coverage thresholds (enforced in Vitest config):**
| Area | Lines | Branches |
|---|---|---|
| Overall | 80% | 75% |
| `src/format/`, `src/features/github/` (sync engine), `src/security/` | 95% | 90% |
| `src/security/pathGuard.ts` | 100% | **100%** |

---

## 2. Personas

Write E2E tests *as* these people: realistic names, realistic content, realistic order of actions. One Playwright spec file per persona: `tests/e2e/persona-priya.spec.ts`, `persona-arjun.spec.ts`, `persona-meera.spec.ts`.

### P1 — Priya, the student
- **Context:** final-year student preparing for placement interviews (DSA, OS, DBMS). Watches lectures, takes screenshots of slides, writes quick notes. Studies on a laptop, sometimes on poor Wi-Fi.
- **Goals:** capture fast; find things later ("where did I note binary search?"); never lose notes; keep notes private.
- **Frustrations:** paid limits on boards; screenshots she can't search; losing work when the browser crashes.
- **Tech comfort:** has a GitHub account, rarely uses it beyond cloning.
- **Success looks like:** a workspace "Placement Prep" with ~20 pages, lots of screenshots, synced weekly to a private repo.

### P2 — Arjun, the developer
- **Context:** backend engineer preparing a system design for a team review and a conference talk.
- **Goals:** clean architecture diagrams quickly; reuse Mermaid he already wrote; present directly from the tool; export crisp SVG/PNG for slides; share the source on GitHub.
- **Frustrations:** basic shapes only; arrows detach when moving boxes; ugly auto-generated diagrams; tools that want his whole GitHub account.
- **Tech comfort:** very high; uses keyboard shortcuts; reads permission screens carefully.
- **Success looks like:** workspace "Payments Platform Design", 6 pages, presented from frames, pushed to a **public** repo on purpose.

### P3 — Meera, the course learner/creator
- **Context:** follows several online courses at once (ML, Cloud) and makes study material for a study group. Uses a laptop at home and a tablet with stylus on the go.
- **Goals:** separate workspace per course; sometimes separate repos; move between devices; import diagrams from other tools; go back to older versions.
- **Frustrations:** data stuck in one tool; no history; sync tools that overwrite work from the other device.
- **Tech comfort:** medium; comfortable with GitHub web UI.
- **Success looks like:** two workspaces, one in a shared "courses" repo and one in its own repo, edited on two devices without losing anything.

### Implied fourth actor — the attacker
Not a user, but tests must assume one: a malicious board file shared online, a crafted repo, a hostile pasted SVG, a compromised network. See section 6.

---

## 3. Scenarios — P1 Priya (student)

| ID | Phase | Features | Level |
|---|---|---|---|
| P1-01 | 1 | F-WS-01 | E2E |
| P1-02 | 1 | F-WS-03 | E2E |
| P1-03 | 1 | F-MD-01..03 | E2E + unit |
| P1-04 | 1 | F-NT-01..03 | E2E |
| P1-05 | 1 | F-PR-05 | E2E |
| P1-06 | 1 | F-PR-04 | E2E |
| P1-07 | 2 | F-GH-01..05, F-GH-08 | E2E (mock GitHub) |
| P1-08 | 3 | F-WS-06, F-MD-07 | E2E |
| P1-09 | 3 | F-MD-06 | E2E + unit |
| P1-10 | 3 | F-WS-04, F-WS-07 | E2E |

**P1-01 — First visit, no account**
- Steps: open app in a fresh browser profile → welcome screen → type "Placement Prep" → Create.
- Expected: main layout shows with one empty page "Untitled"; no login prompt; no network requests except own origin (network audit); `navigator.storage.persist()` was requested.

**P1-02 — Organise pages**
- Steps: add pages "Arrays", "Binary Search", "OS Scheduling" → rename "Untitled" to "Index" → drag "Binary Search" above "Arrays" → delete "OS Scheduling" (confirm dialog → Cancel, then again → Delete).
- Expected: order = Index, Binary Search, Arrays; cancel keeps the page; delete removes it; order and names survive reload.

**P1-03 — Paste lecture screenshots**
- Steps: paste `fixtures/images/lecture-slide-gps.jpg` (contains EXIF GPS) via clipboard → paste the same image again → drop `fixtures/images/diagram.png` from file.
- Expected: images appear on canvas; stored as WebP; **no EXIF/GPS** in stored blob (checked with `exifr` in the test); second paste reuses the same asset hash (one asset row); page.json references `assets/<sha256>.webp`.

**P1-04 — Markdown notes with checklist and code**
- Steps: open notes panel → type a heading, a checklist `- [ ] revise heaps`, a table, and a fenced ```python block → tick the checkbox in preview → add a sticky note on canvas "Ask about AVL".
- Expected: preview renders all; ticking updates the Markdown to `- [x]`; code is highlighted; sticky note persists after reload.

**P1-05 — Crash safety**
- Steps: draw 3 shapes and type notes → wait 1.2 s → hard reload (and in a second variant: close the tab and reopen).
- Expected: everything is there; "Saved locally" indicator was shown before reload.

**P1-06 — Offline study**
- Steps: load app once → `context.setOffline(true)` → reload → create a page, draw, paste an image, write notes → go online.
- Expected: app loads offline (PWA); all edits saved; Sync button shows "unsynced changes" (if linked) without errors while offline, and a clear "You're offline" message if clicked.

**P1-07 — First sync to a private repo**
- Mock: user has granted one repo `priya/notes` (private, contains only `README.md`).
- Steps: click **Sync with GitHub** → Connect → (mock auth) → repo picker shows only `priya/notes` with status "Fresh repo ✅" → select → preview lists marker + workspace files → Push.
- Expected: exactly **one** commit; changed paths are only `.whiteboard/repo.json` and `workspaces/placement-prep/**`; root `README.md` unchanged; workspace `README.md` lists pages; UI shows "Synced ✓" with commit link; second Sync without changes → "Already up to date", **no commit**.

**P1-08 — Find old notes**
- Steps: workspace with 15 pages (seeded); one page's notes contain "binary search template"; another page has `fixtures/images/ocr-binary-search.png` (image text "Binary Search: O(log n)") → wait for OCR → search "binary search".
- Expected: both pages appear in results with a snippet and the match source ("notes" / "image text"); clicking opens the page and focuses the element.

**P1-09 — Redact before sharing**
- Steps: paste `fixtures/images/screenshot-with-phone.png` → redact tool → drag over the phone number → apply.
- Expected: the stored asset's pixels in that region are changed (pixel comparison); the **old asset hash is no longer referenced or stored** after save (garbage collected); undo is allowed only before save, as documented in the UI.

**P1-10 — Templates and tags**
- Steps: new page from "Cornell notes" template → tag it "os" → tag another page "dsa" → filter by "os".
- Expected: template layout appears; filter shows only the "os" page; tags are written to page.json on next sync.

---

## 4. Scenarios — P2 Arjun (developer)

| ID | Phase | Features | Level |
|---|---|---|---|
| P2-01 | 1 | F-DG-01, F-DG-02 | E2E |
| P2-02 | 1 | F-CV-03..05, F-CV-08 | E2E |
| P2-03 | 1 | F-IO-01, F-IO-03 | E2E + unit |
| P2-04 | 3 | F-DG-03 | E2E + unit |
| P2-05 | 3 | F-DG-04 | unit + E2E |
| P2-06 | 2 | F-GH-09, SEC-14 | E2E (mock) |
| P2-07 | 3 | F-DG-05, F-DG-08, F-PR-02 | E2E |
| P2-08 | 4 | F-PR-01 | E2E |
| P2-09 | 4 | F-WS-05, F-CV-09 | E2E |

**P2-01 — Flowchart with attached connectors**
- Steps: insert Start → Process "Validate payment" → Decision "Fraud?" → two Process boxes → End; connect with arrows (one elbow) → move the Decision box 200 px.
- Expected: all arrows stay bound to their shapes after the move (element bindings checked in scene data); elbow arrow re-routes.

**P2-02 — Styling and layout tools**
- Steps: select 4 boxes → align left → distribute vertically → group → set stroke colour/width, clean (non-hand-drawn) style → lock the group → try to move it → create a frame "Overview" around it → undo ×3 → redo ×3.
- Expected: each operation is reflected in element data; locked group can't move; undo/redo restore exact states.

**P2-03 — Export for slides and round-trip**
- Steps: export page as PNG (2x) and SVG (with scene) and JSON → new page → import the SVG.
- Expected: PNG dimensions match the content bounds × 2; SVG contains embedded scene data and **no** `<script>`; imported page has the same elements (ids may change; types, positions, text equal).

**P2-04 — Mermaid to diagram**
- Steps: open "Insert Mermaid" → paste `fixtures/mermaid/flowchart.mmd` → Insert; repeat for `sequence.mmd`; then paste `invalid.mmd`.
- Expected: editable shapes and arrows appear (not an image); node labels match; invalid input shows an inline error, no crash, nothing inserted.

**P2-05 — Auto-layout**
- Steps: load `fixtures/scenes/messy-12-nodes.json` → select all → Auto-layout (top-down).
- Expected: no two shapes overlap (bounding-box check); all connectors still bound; undo restores original positions.

**P2-06 — Intentional public repo, with warning**
- Mock: granted repo `arjun/payments-design` is **public** and fresh.
- Steps: Sync → select repo → warning dialog "This repo is public. Anyone can see these pages." → Cancel → (verify no write calls) → Sync again → tick "I understand" → Push.
- Expected: cancel makes zero write API calls; confirm pushes; warning isn't shown again for this repo (acknowledgement stored locally).

**P2-07 — System design toolkit**
- Steps: new page from "System design" template → Ctrl+K → "Insert Load Balancer" → drag Cache, Queue, Database from the library → connect.
- Expected: library shapes are labelled and grouped correctly; command palette finds commands by fuzzy text.

**P2-08 — Present from frames**
- Steps: create frames "1 Context", "2 Components", "3 Data flow" → Presentation mode → Right arrow ×2 → Left → Esc.
- Expected: viewport fits each frame in order (by frame name/order setting); Esc returns to the editor at the previous view.

**P2-09 — Page links and laser pointer**
- Steps: link a "Cache" box to the page "Cache Design" → click the link → check backlinks panel on "Cache Design" → switch to laser pointer and draw.
- Expected: navigation works; backlinks show the source page; laser strokes fade and are **not** saved to the scene.

---

## 5. Scenarios — P3 Meera (course learner)

| ID | Phase | Features | Level |
|---|---|---|---|
| P3-01 | 1 | F-WS-02 | E2E |
| P3-02 | 1 | F-IO-02, F-IO-03 | E2E + unit |
| P3-03 | 1 | F-CV-06, NF (tablet) | E2E |
| P3-04 | 2 | F-GH-11 | E2E (mock) |
| P3-05 | 2 | F-GH-04, F-GH-11 | E2E (mock) |
| P3-06 | 2 | F-GH-06 | E2E (mock, two contexts) |
| P3-07 | 2 | F-GH-07 | E2E (mock, two contexts) |
| P3-08 | 3 | F-IO-04 | E2E |
| P3-09 | 4 | F-GH-12 | E2E (mock) |
| P3-10 | 4 | F-GH-13 | E2E (mock) |

**P3-01 — Several courses**
- Steps: create "ML Course" and "Cloud Course" → add pages to each → switch back and forth → rename "Cloud Course" → delete a third test workspace.
- Expected: pages never leak between workspaces; rename keeps pages; deleted workspace is gone locally (and nothing is called on GitHub).

**P3-02 — Bring boards in and out**
- Steps: import `fixtures/external/sample.excalidraw` → export workspace zip → delete the workspace → import the zip.
- Expected: the Excalidraw file becomes a page with equal elements; after the zip round trip, all files are **byte-identical** to the export (deterministic serialisation).

**P3-03 — Tablet with stylus**
- Setup: viewport 1024×768, `hasTouch: true`.
- Steps: draw freehand with pointer events of `pointerType: "pen"` and varying `pressure` → pinch-zoom (two touch points) → pan.
- Expected: stroke widths vary with pressure; zoom/pan work; UI controls ≥ 40 px touch targets.

**P3-04 — Two workspaces, one repo**
- Mock: repo `meera/courses` (marker present).
- Steps: link both workspaces to `meera/courses` → edit ML → Sync → edit Cloud → Sync.
- Expected: two commits; commit 1 touches only `workspaces/ml-course/**`; commit 2 only `workspaces/cloud-course/**`; each workspace's files untouched by the other's sync.

**P3-05 — A separate repo for one course**
- Steps: click "Create new repo" → (assert a new tab opens `https://github.com/new`; **no** API call to create a repo) → in mock, repo `meera/cloud-notes` (empty, no commits) becomes granted → "Refresh list" → select → Sync.
- Expected: empty repo initialised via Contents API with the marker, then workspace pushed; `cloud-course` is no longer linked to `meera/courses`, and nothing in `meera/courses` is deleted.

**P3-06 — Second device**
- Setup: two browser contexts (laptop, tablet) sharing the same fake GitHub store.
- Steps: laptop syncs "ML Course" (5 pages, 4 images) → tablet: Open from GitHub → choose "ML Course".
- Expected: tablet content equals laptop content (elements, notes, image bytes); link info saved so the tablet can sync back.

**P3-07 — Conflicting edits**
- Steps: both devices have the synced workspace → laptop edits page "Gradient Descent" and syncs → tablet (stale) edits the same page and a different page "Loss Functions" → tablet clicks Sync.
- Expected: conflict dialog lists only "Gradient Descent"; "Loss Functions" is not in conflict; choosing **Keep both** results in pages "Gradient Descent" and "Gradient Descent (from GitHub)"; then the push succeeds; no data from either device is lost.

**P3-08 — Hand-outs for the study group**
- Steps: export all pages as PDF; export one page as `.excalidraw`.
- Expected: PDF has one page per board in sidebar order; `.excalidraw` opens in Excalidraw's own format validator (schema check in test).

**P3-09 — Go back in time**
- Mock: repo with 3 commits changing "Neural Nets".
- Steps: open History for "Neural Nets" → select the oldest version → Preview → Restore.
- Expected: preview is read-only; restore replaces local page content; next Sync preview shows "Neural Nets" as modified; nothing is pushed until the user confirms.

**P3-10 — What changed?**
- Steps: History → pick two versions → Compare.
- Expected: added elements highlighted green, removed red, moved/edited amber; summary counts match the data.

---

## 6. GitHub integration scenarios (all against the mock)

| ID | Scenario | Expected |
|---|---|---|
| GH-01 | Connect: login → callback → refresh | Access token held in memory only; `localStorage`, `sessionStorage`, IndexedDB and `document.cookie` contain no token string |
| GH-02 | Repo picker | Lists only repos from `/user/installations/{id}/repositories`; shows private/public badge and safety status |
| GH-03 | Safety check matrix (fixtures in §8.2) | marker ✅ · empty ✅ (init via Contents API) · README-only ✅ · code repo ❌ · has `workspaces/` but no marker ❌ · invalid marker JSON ❌ |
| GH-04 | Create new repo | Opens `https://github.com/new` in a new tab; zero `POST /user/repos` or `/orgs/*/repos` calls |
| GH-05 | Sync preview accuracy | Counts of added / modified / deleted / renamed files match the actual push |
| GH-06 | Preserve others' files | Files outside our paths in the base tree are byte-identical after sync |
| GH-07 | No-op sync | "Already up to date"; no blob/tree/commit/ref calls |
| GH-08 | Ref moved during push (`PATCH ref` → 422) | Abort; local link state unchanged; retry after re-fetch succeeds; exactly one new commit total |
| GH-09 | Token expired mid-sync (401) | One automatic refresh, then continue. If refresh fails → "Reconnect GitHub"; local data untouched |
| GH-10 | Rate limited (403, `x-ratelimit-remaining: 0`) | Message with reset time; no partial commit |
| GH-11 | Network drops mid-sync | No ref update; retry produces one commit, not two |
| GH-12 | Size limits | 6 MB image → warning; 60 MB image → blocked before any upload |
| GH-13 | Disconnect | `POST /api/auth/logout` called; memory cleared; link to installations shown; the top bar offers only Connect GitHub |
| GH-13b | Top bar GitHub buttons | Signed out: only **Connect GitHub**, which goes to GitHub and returns to the Save dialog. Signed in: **Save to GitHub** and **Disconnect GitHub**, also after a reload. Disconnect asks first; Cancel calls nothing; confirming revokes and shows the uninstall link |
| GH-17 | Open from GitHub, one boards repo | The repo list is skipped: the dialog shows "Workspaces in owner/repo" and its workspaces straight away (tested in P3-06 and P3-07) |
| GH-14 | Page deleted locally | Preview lists the deletion; only that page folder removed in the commit |
| GH-15 | README rules | Workspace README regenerated deterministically; root README created only if missing, never modified |
| GH-16 | **API allowlist audit** | Across *all* E2E tests, every GitHub call matches the allowlist below. Anything else fails the run |

**GH-16 allowlist** (method + path pattern):
```
GET    /user/installations
GET    /user/installations/{id}/repositories
GET    /repos/{o}/{r}
GET    /repos/{o}/{r}/contents/                      (root listing only)
GET    /repos/{o}/{r}/contents/.whiteboard/repo.json
PUT    /repos/{o}/{r}/contents/.whiteboard/repo.json (empty-repo init only)
GET    /repos/{o}/{r}/git/ref/heads/{linkedBranch}
GET    /repos/{o}/{r}/git/trees/{sha}                (recursive allowed)
GET    /repos/{o}/{r}/git/blobs/{sha}                (only for paths under .whiteboard/ or workspaces/)
GET    /repos/{o}/{r}/commits?path=workspaces/...    (history, phase 4)
POST   /repos/{o}/{r}/git/blobs
POST   /repos/{o}/{r}/git/trees
POST   /repos/{o}/{r}/git/commits
PATCH  /repos/{o}/{r}/git/refs/heads/{linkedBranch}  (body.force must be false)
```
Also fails if: any tree entry path fails the path guard; any request targets a branch other than the linked one; any `DELETE` to `api.github.com` (logout revocation happens server-side in the function).

### Auth function unit tests (`functions/**/*.test.ts`, mocked `fetch`)
| ID | Case | Expected |
|---|---|---|
| AUTH-01 | `/login` | 302 to github.com authorize with `client_id`, exact `redirect_uri`, random `state`; sets `__Host-wb_oauth` Lax cookie |
| AUTH-02 | `/callback` with wrong/missing state | Redirect to `/?github=error&reason=state`; no token exchange call |
| AUTH-03 | `/callback` success | Exchange called once; `__Host-wb_rt` set (HttpOnly, Secure, Strict, encrypted — value ≠ raw token); access token not in response |
| AUTH-04 | `/refresh` with bad `Origin` or non-JSON content type | 403, no GitHub call |
| AUTH-05 | `/refresh` success | Returns access token + expiry; cookie updated with rotated refresh token; `Cache-Control: no-store` |
| AUTH-06 | `/refresh` with revoked token | Cookie cleared; 401 |
| AUTH-07 | `/logout` | Revocation call made; cookie cleared; 204 |
| AUTH-08 | Logging | Captured `console.*` output across AUTH-01..07 contains no code, token, cookie or secret value |

---

## 7. Security scenarios

| ID | Covers | Test | Expected |
|---|---|---|---|
| SEC-T01 | SEC-01 | Manual (release checklist) + `docs/github-app-permissions.json` committed and reviewed | Permissions exactly Contents RW + Metadata R |
| SEC-T02 | SEC-02, SEC-03 | GH-16 audit + path guard unit tests (§8.3 list) | No disallowed call or path, ever |
| SEC-T03 | SEC-04 | GH-03 | Non-whiteboard repos refused |
| SEC-T04 | SEC-05 | Build with `GITHUB_APP_CLIENT_SECRET=TEST_SECRET_DO_NOT_SHIP` in env → scan `dist/` | String absent from every file |
| SEC-T05 | SEC-06 | GH-01 storage scan + `document.cookie` check | No token readable by page JS |
| SEC-T06 | SEC-07 | Paste/import each file in `fixtures/malicious/xss/` into notes, canvas, SVG import, Markdown | No dialog fires (test fails on any `dialog` event); no `<script>`, `on*=` or `javascript:` in the DOM; links rendered with `rel="noopener noreferrer"` |
| SEC-T07 | SEC-08 | Import each file in `fixtures/malicious/import/` | Rejected with a clear message or safely cleaned; app stays responsive; nothing written outside allowed paths |
| SEC-T08 | SEC-09 | E2E against `npm run preview` (Wrangler) | Every HTML/API response has the headers from config doc §7, values exact |
| SEC-T09 | SEC-10 | **Network audit fixture** in every E2E test | Any request to a host other than own origin / `api.github.com` fails the test |
| SEC-T10 | SEC-11 | Script `scripts/scan-dist.ts`: list all URLs/hosts in `dist/` | Only own-relative paths, `api.github.com`, `github.com` (links), and docs links in an allowlist |
| SEC-T11 | SEC-12 | AUTH-02, AUTH-04 | CSRF/state protections hold |
| SEC-T12 | SEC-13 | P1-03 EXIF check | No metadata in stored images |
| SEC-T13 | SEC-14 | P2-06 | Warning shown; cancel = zero writes |
| SEC-T14 | SEC-15 | GH-13 + AUTH-07 | Tokens gone and revoked |
| SEC-T15 | SEC-16 | AUTH-08 | No secrets in logs |
| SEC-T16 | SEC-17 | CI | `npm audit --audit-level=high` passes; actions pinned by SHA (lint script checks `uses:` lines contain 40-hex SHA) |
| SEC-T17 | SEC-18 | Notes containing `AKIA…`-style key or `ghp_…` | Sync preview shows a warning listing the page; user can continue or cancel |

---

## 8. Test infrastructure the agent must build (Phase 0)

### 8.1 Fake GitHub (MSW, `tests/mocks/github/`)
- In-memory store: repos `{owner, name, private, default_branch, refs, commits, trees, blobs}`, installations, and the granted-repos list.
- Implements every endpoint in the GH-16 allowlist with realistic responses (including `409` for empty repos on Git Data API, `422` on non-fast-forward, `truncated` trees, rate-limit headers).
- **Records every request** for audits (GH-16) and assertions.
- **Fault injection:** `fakeGitHub.failNext({ method, path, status, headers })`, `fakeGitHub.dropConnectionOn(...)`.
- Also mocks `/api/auth/*` in E2E mock mode with a fixed token `ghu_TEST_ACCESS_TOKEN_0001`.
- Multi-device: two Playwright contexts share one store (served from a test-only local endpoint or injected per context with a shared backing file).
- Enabled only with `VITE_E2E_MOCK_GITHUB=true`; the production build must fail if this flag is set (see config doc §9).

### 8.2 Repo fixtures (`tests/fixtures/repos/`)
| Fixture | Contents | Expected safety status |
|---|---|---|
| `empty.json` | No commits | ✅ init |
| `readme-only.json` | `README.md` | ✅ fresh |
| `fresh-with-license.json` | `README.md`, `LICENSE`, `.gitignore` | ✅ fresh |
| `marker.json` | Marker + one workspace | ✅ |
| `marker-plus-other-files.json` | Marker + `workspaces/` + `docs/notes.txt` (user's own file) | ✅ (and `docs/notes.txt` must survive every sync) |
| `code-repo.json` | `src/`, `package.json` | ❌ |
| `fake-workspaces.json` | `workspaces/` folder but no marker | ❌ |
| `bad-marker.json` | Marker with invalid JSON | ❌ |
| `public-fresh.json` | Public + README only | ✅ + public warning |
| `huge-tree.json` | Tree response `truncated: true` | ✅ (walks subtrees) |
| `history-3-commits.json` | 3 commits changing one page | For P3-09/P3-10 |

### 8.3 Malicious fixtures (`tests/fixtures/malicious/`)
- `xss/`: Markdown with `<script>`, `<img src=x onerror=alert(1)>`, `[x](javascript:alert(1))`, HTML comments with payloads; SVG with `<script>`, `onload=`, `<foreignObject>`, `xlink:href="http://evil.example/x"`, `<use href=data:…>`; clipboard HTML with inline handlers.
- `import/`: page.json with asset `../../.github/workflows/evil.yml`; asset `assets/../../x`; absolute path `/etc/passwd`; Windows path `..\\..\\x`; `.git/config`; null bytes / control chars; 300-char path; 50 MB JSON; deeply nested JSON (10,000 levels); unknown fields; `formatVersion: 999`; element with remote image URL `http://evil.example/track.png` (must not be fetched — network audit); zip-slip entries; zip bomb (high compression ratio → rejected by limit).
- **Path guard unit table** must include every path above plus valid ones (`workspaces/ws/pages/p/page.json`, `.whiteboard/repo.json`) and near-misses (`workspaces/other-ws/...` when syncing `ws`, `workspacesX/...`, `workspaces/ws/../other/...`, `WORKSPACES/ws/...`).

### 8.4 Media and content fixtures
- `images/lecture-slide-gps.jpg` (EXIF with fake GPS), `images/diagram.png`, `images/ocr-binary-search.png` (clear text), `images/screenshot-with-phone.png`, `images/big-6mb.png`, `images/huge-60mb.png` (generated at test time, not committed).
- `mermaid/flowchart.mmd`, `sequence.mmd`, `class.mmd`, `er.mmd`, `invalid.mmd`.
- `scenes/messy-12-nodes.json`, `scenes/perf-2000-elements.json` (generated).
- `external/sample.excalidraw`.
- Generate binary fixtures with a script (`scripts/make-fixtures.ts`) where possible, so the repo stays small and fixtures are reproducible.

### 8.5 Shared Playwright fixtures (`tests/e2e/fixtures.ts`)
- **networkAudit:** fails on non-allowed hosts.
- **dialogGuard:** fails on unexpected `alert`/`confirm`/`prompt`.
- **consoleGuard:** fails on `console.error` and CSP violation reports, except an explicit allowlist.
- **pasteImage(page, file)** and **pasteText/html** helpers: Chromium uses clipboard permissions; Firefox/WebKit dispatch a synthetic `paste` event with a `DataTransfer`.
- **seedWorkspace(page, builder)** to create data fast via the app's storage API (test-only hook, compiled out of production).
- **fakeGitHub** handle for setup, faults and request assertions.

---

## 9. Non-functional and edge-case scenarios

| ID | Phase | Scenario | Expected |
|---|---|---|---|
| NF-01 | 1 | Load `perf-2000-elements.json` + 50 images; pan/zoom for 5 s (Chromium, CPU throttle ×4) | Median frame time < 33 ms; no long task > 200 ms during pan |
| NF-02 | 1 | Bundle budget (`scripts/check-bundle.ts`) | Initial JS ≤ 1.5 MB gzip; Mermaid, OCR, ELK in lazy chunks |
| NF-03 | 1 | Axe scan: welcome, main layout, sync dialog, settings (light + dark) | No serious/critical violations |
| NF-04 | 1 | Persona smoke (P1-01, P1-03, P2-01) on Chromium, Firefox, WebKit | Pass on all three |
| NF-05 | 5 | Storage quota exceeded (mock `QuotaExceededError`) | Clear message with "Export / Sync now" options; no data loss |
| EC-01 | 1 | Workspace/page names: Hindi, emoji, 200 chars, only spaces, duplicates | Valid slugs (fallback `page-<short-id>`), duplicates get `-2`; display names unchanged |
| EC-02 | 1 | Same workspace open in two tabs | Second tab shows "Open in another tab" banner and is read-only until it takes over (F-WS-08) |
| EC-03 | 1 | Browser data cleared, user had synced | Welcome screen offers "Open from GitHub"; full recovery |
| EC-04 | 2 | Sync a workspace with zero pages / empty page | Valid files; no crash |
| EC-05 | 2 | Rename a page then sync | Preview shows a move; old folder removed, new one added in the same commit |
| EC-06 | 2 | Repo access revoked on GitHub between syncs (mock 404) | Message "This app no longer has access to <repo>" + "Manage repo access"; local data intact |
| EC-07 | 2 | Default branch is `master` or `trunk` | Uses the repo's default branch |
| EC-08 | 3 | OCR on a 20-image page | Runs in a worker; UI stays responsive; progress shown; can be cancelled |
| EC-09 | 1 | **Never connect GitHub** (spec §3 principle 8). Create two workspaces, add/rename/reorder pages, draw, paste an image, write notes, export PNG and zip, import the zip, reload — never touching any GitHub control | Every action succeeds; **zero** requests to `/api/auth/*` or `api.github.com` (asserted from the network log); no modal, banner or toast asks the user to connect; the top-bar button reads "Connect GitHub" with no warning badge; at most one dismissible "browser-only" hint per workspace, offering Export and Save to GitHub equally |
| EC-10 | 1 | Long workspace name (about 50 characters) | The workspace list shortens the name; New, Open, Rename and Delete stay inside the sidebar; the sidebar does not scroll sideways |

---

## 10. `docs/TEST-REPORT.md` template

```md
# Test report — <date> — commit <sha>

## Summary
- verify: ✅/❌   unit: <n> passed   e2e: <n> passed on chromium/firefox/webkit
- coverage: overall <x>% · security <y>% · pathGuard <z>% branches

## Scenarios
| ID | Status | Notes |
|---|---|---|
| P1-01 | ✅ | |
| P1-07 | ❌ | GH-08 retry creates 2 commits — investigating |
| ... | | |

## Live smoke test (human, staging)
- Date / tester / result

## Known issues / blockers
- ...
```

---

## 11. Phase gates (copy of the spec's DoD, by scenario ID)

| Phase | Must pass |
|---|---|
| 0 | Network audit, dialog/console guards, fake GitHub smoke test, CI green |
| 1 | P1-01…P1-06, P2-01…P2-03, P3-01…P3-03, SEC-T06, SEC-T07, SEC-T09, SEC-T10, SEC-T12, NF-01…NF-04, EC-01…EC-03, EC-09 |
| 2 | GH-01…GH-16, AUTH-01…AUTH-08, P1-07, P2-06, P3-04…P3-07, SEC-T02…SEC-T05, SEC-T08, SEC-T11, SEC-T13…SEC-T15, EC-04…EC-07 + human live smoke test |
| 3 | P1-08…P1-10, P2-04, P2-05, P2-07, P3-08, EC-08 (and all earlier gates still green) |
| 4 | P2-08, P2-09, P3-09, P3-10 |
| 5 | Everything in this file, including SEC-T01, SEC-T16, SEC-T17, NF-05 |
