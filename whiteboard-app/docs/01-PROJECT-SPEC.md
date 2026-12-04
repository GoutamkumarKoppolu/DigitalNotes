# Whiteboard App — Project Specification (Agent Brief)

> **Who this is for:** coding agents (and humans) building this project.
> **Companion files (read all three before writing code):**
> - `01-PROJECT-SPEC.md` — *this file*: what to build, why, and how it must behave.
> - `02-CONFIG-AND-DEPLOYMENT.md` — accounts, GitHub App, environment variables, hosting, CI/CD.
> - `03-TEST-SCENARIOS.md` — personas, scenario test cases, and the self-verification loop.
>
> Spec version: 1.1 · Date: 2026-12-03 · Status: approved direction, Phase 0 in progress.
> v1.1: GitHub is an **optional add-on**, never required (see §3 principle 8, §19, `docs/DECISIONS.md`). Expanded shape library (DECISIONS).

---

## 0. Instructions for agents (read first)

### 0.1 Coding guidelines to follow
Use the **Karpathy coding guidelines** from https://github.com/multica-ai/andrej-karpathy-skills (MIT licensed).

Install one of two ways, from inside the project folder:
- **Claude Code plugin (recommended by that repo):**
  ```
  /plugin marketplace add forrestchang/andrej-karpathy-skills
  /plugin install andrej-karpathy-skills@karpathy-skills
  ```
  (The repo's README points at `forrestchang/…`; the user linked the `multica-ai/…` copy. Read the rules file before installing and use whichever matches.)
- **Or copy the rules file** into the project root as `CLAUDE.md` (merge with the project-specific rules in section 0.2 below):
  `https://raw.githubusercontent.com/multica-ai/andrej-karpathy-skills/main/CLAUDE.md`

The four principles, in short:
1. **Think before coding** — state assumptions, surface ambiguities, ask instead of guessing silently.
2. **Simplicity first** — the minimum code that meets the requirement; no speculative features or abstractions.
3. **Surgical changes** — touch only what the task needs; don't reformat or refactor unrelated code.
4. **Goal-driven execution** — turn each task into a verifiable goal (a test), state a short plan with a check per step.

### 0.2 Project-specific rules (these override any default behaviour)
1. **Security rules in section 11 are hard requirements.** Never weaken, skip, or "temporarily disable" them. If a rule blocks you, stop and ask the human.
2. **No new network destinations.** The app may only talk to its own origin and `https://api.github.com`. Adding any other host (CDN, analytics, fonts, error reporting, AI APIs) requires a spec change approved by the human.
3. **No analytics, telemetry, tracking or error-reporting services. Ever.**
4. **Work phase by phase** (section 15). Don't start a phase until the previous phase's Definition of Done passes.
5. **Every feature has tests.** A task is done only when `npm run verify` is green and the matching scenarios in `03-TEST-SCENARIOS.md` pass.
6. **Pin exact dependency versions** (no `^` / `~`). Check each new dependency's license is MIT/Apache-2.0/BSD/ISC.
7. **Keep docs current.** Update `docs/PROGRESS.md` after each task and `docs/DECISIONS.md` for any decision not in this spec.
8. **Open decisions (section 18) are the human's.** Use the stated placeholder and move on; don't invent answers.
9. **Verify facts that may have changed** (library APIs, GitHub API behaviour, free-tier limits) against official docs before relying on them. This spec was written from knowledge current to mid-2026.

### 0.3 Where to put these files
When scaffolding the project, move these three files into `docs/` in the new repo (`docs/01-PROJECT-SPEC.md`, etc.) and keep them under version control.

---

## 1. Vision and problem

### 1.1 Problem
People who think visually (students, developers, self-learners) use whiteboard tools like Excalidraw, tldraw, draw.io and Miro. The common pain points:
- **Paywalls:** multiple boards/pages, cloud storage and history are paid features.
- **Limited options:** basic shapes only, weak flowchart tools, no domain shape libraries.
- **Lock-in:** your notes live on someone else's server, in their format.
- **No real history:** you can't see how a diagram evolved or roll back.
- **Screenshots are dead pixels:** you can paste them but not search the text inside them.

### 1.2 Vision
A **free, open-source, privacy-first whiteboard** where:
- You organise work into **workspaces** with multiple **pages**.
- Each page mixes **drawings, flowcharts, written notes, and screenshots**.
- Everything works **offline, in the browser, with no account**.
- When you're ready, one **"Sync with GitHub"** button pushes your work to **your own GitHub repo**, as clean, readable, portable files.
- **GitHub is optional.** The whole whiteboard (workspaces, pages, drawing, notes, screenshots, import/export) works without ever connecting GitHub. Connecting is how you save your work off-device (backup, other devices, history). It is never a prerequisite.
- The app **never sees or stores your data** on any server it controls, and touches **only** the repo you choose.

### 1.3 Non-goals (for v1)
- Real-time multi-user collaboration (needs a server; considered later).
- A hosted backend, database, or user accounts of our own.
- Background/automatic syncing.
- Mobile-native apps (the web app must still work on tablets and touch).
- Built-in AI features that call third-party APIs (considered later, bring-your-own-key only).

---

## 2. Target users (personas)

Full scenarios are in `03-TEST-SCENARIOS.md`. Summary:

| Persona | Who | Main jobs |
|---|---|---|
| **P1 — Priya, the student** | Preparing for exams/interviews | Fast note-taking, pasting lecture screenshots, highlighting, searching old notes, studying offline, keeping notes safe in a private repo |
| **P2 — Arjun, the developer** | Designing systems for a review or presentation | Flowcharts and architecture diagrams, cloud/system-design shapes, Mermaid → diagram, auto-layout, presentation mode, exporting PNG/SVG, sharing via GitHub |
| **P3 — Meera, the course learner/creator** | Following several courses across devices | Many workspaces, multiple repos, moving between laptop and tablet, importing/exporting boards, templates, version history |

Every feature should be justified by at least one persona.

---

## 3. Core principles

1. **Local-first:** the browser (IndexedDB) is the primary store. The app is fully usable with no login and no network.
2. **User owns the data:** data lives in the user's browser and the user's GitHub repo, in an open, documented format.
3. **Least privilege:** the GitHub integration requests the minimum permissions, on only the repos the user selects, and writes only inside its own folders.
4. **Explicit sync:** nothing leaves the device until the user clicks **Sync** and confirms a preview of the changes.
5. **Zero data collection:** no server database, no analytics, no logs of user content.
6. **Free to run:** static hosting + one tiny stateless function, all on free tiers.
7. **Open source:** the code is public so anyone can verify these promises.
8. **GitHub is an optional add-on:** no feature outside §5.7 may require a GitHub connection, and the app never forces or nags the user to connect. A user who never connects makes **zero** requests to `/api/auth/*` or `api.github.com`. Until they connect, the only GitHub UI is the neutral **Save to GitHub** button and the "Open from GitHub" option on the welcome screen. Because unconnected work lives only in this browser, the app shows a calm, dismissible hint that browser data can be lost if site data is cleared. The hint offers **Export** and **Save to GitHub** as equal options, and shows at most once per workspace.

---

## 4. Glossary

| Term | Meaning |
|---|---|
| **Workspace** | A named collection of pages (e.g., "System Design Prep"). Maps to a folder `workspaces/<workspace-slug>/` in a repo. |
| **Page** | One whiteboard: an infinite canvas plus a Markdown notes panel. Maps to `workspaces/<ws>/pages/<page-slug>/`. |
| **Asset** | A binary file used by a page (screenshot, image). Stored in the page's `assets/` folder, named by content hash. |
| **Whiteboard repo** | A GitHub repo the user created and granted the app access to. Contains the marker file `.whiteboard/repo.json`. |
| **Marker file** | `.whiteboard/repo.json`. Proves the repo is managed by this app. The app refuses to write to repos without it (except fresh repos, see 10.4). |
| **Sync** | The explicit user action that pushes a workspace's local changes to its repo as **one commit**. |
| **Open from GitHub** | Loading a workspace from a repo into the browser (e.g., on another device). |
| **Link** | Associating a local workspace with a repo + branch for syncing. |

---

## 5. Feature list

Priority: **M** = must (v1), **S** = should, **C** = could (later). Phase numbers refer to section 15. IDs are referenced by tests.

### 5.1 Workspaces and pages
| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-WS-01 | Welcome screen: create a workspace by entering a name | M | 1 |
| F-WS-02 | Multiple workspaces; switcher in the sidebar; rename; delete (with confirm) | M | 1 |
| F-WS-03 | Pages within a workspace, shown as a sidebar list and tabs; add, rename, duplicate, delete (confirm), drag to reorder | M | 1 |
| F-WS-04 | Page tags; filter pages by tag | S | 3 |
| F-WS-05 | Links between pages (a shape or text links to another page), with backlinks panel | S | 4 |
| F-WS-06 | Global search across all pages of a workspace: canvas text, notes, OCR text of images | S | 3 |
| F-WS-07 | Templates when creating a page (see F-DG-08) | S | 3 |
| F-WS-08 | Multi-tab safety: if a workspace is open in another tab, show a banner and make this tab read-only until the user takes over (BroadcastChannel / Web Locks) | M | 1 |

### 5.2 Canvas and drawing (built on Excalidraw)
| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-CV-01 | Infinite canvas: pan, zoom, select, multi-select, lasso | M | 1 |
| F-CV-02 | Shapes: rectangle, ellipse, diamond, line, arrow, text, freehand, image | M | 1 |
| F-CV-03 | Styling: stroke/fill colour, stroke width/style, opacity, font size, hand-drawn vs clean style | M | 1 |
| F-CV-04 | Align, distribute, group, lock, layer order, snap to grid | M | 1 |
| F-CV-05 | Undo/redo; copy/paste of elements | M | 1 |
| F-CV-06 | Pen pressure and stylus/touch support | M | 1 |
| F-CV-07 | Dark mode (app and canvas) | M | 1 |
| F-CV-08 | Frames (named regions) | S | 1 |
| F-CV-09 | Laser pointer | S | 4 |

### 5.3 Diagrams and flowcharts
| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-DG-01 | Connectors that stay attached when shapes move; straight, curved, elbow | M | 1 |
| F-DG-02 | Flowchart shape set (start/end, process, decision, I/O, document, database) | M | 1 |
| F-DG-03 | Mermaid → editable diagram (flowchart, sequence, class, ER at minimum) | S | 3 |
| F-DG-04 | Auto-layout: tidy a selected diagram (top-down / left-right) | S | 3 |
| F-DG-05 | System-design shape library: client, load balancer, API gateway, service, cache, queue, database, CDN, object storage, DNS | S | 3 |
| F-DG-06 | UML/ER/network shape libraries | C | 3 |
| F-DG-07 | Cloud provider icon libraries (AWS/GCP/Azure) — **only if license allows redistribution; check before adding** | C | 3 |
| F-DG-08 | Templates: blank, flowchart, system design, sequence, mind map, kanban, retro, Cornell notes, study plan | S | 3 |

### 5.4 Writing and notes
| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-NT-01 | Notes panel per page (Markdown editor + preview), resizable, collapsible | M | 1 |
| F-NT-02 | Markdown: headings, lists, checklists (clickable), tables, links, code blocks with syntax highlighting | M | 1 |
| F-NT-03 | Sticky notes on canvas | M | 1 |
| F-NT-04 | All rendered Markdown sanitized (see SEC-07) | M | 1 |

### 5.5 Screenshots and media
| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-MD-01 | Paste image from clipboard (Ctrl/Cmd+V), drag-drop, file picker | M | 1 |
| F-MD-02 | Images compressed to WebP; deduplicated by SHA-256 | M | 1 |
| F-MD-03 | EXIF/metadata stripped from all images on import (re-encode) | M | 1 |
| F-MD-04 | Crop image in place | S | 3 |
| F-MD-05 | Annotations: arrows, numbered callouts, highlight boxes | S | 3 |
| F-MD-06 | Blur/redact tool (destructive: the redacted pixels are replaced in the stored image) | M | 3 |
| F-MD-07 | Local OCR (Tesseract.js, self-hosted, runs in a Web Worker) so image text is searchable | S | 3 |
| F-MD-08 | Size warnings: warn > 5 MB per image after compression; block > 50 MB | M | 1 |

### 5.6 Import / export
| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-IO-01 | Export page as PNG, SVG (with embedded scene for re-import), and JSON (our page format) | M | 1 |
| F-IO-02 | Export workspace as a `.zip` of the exact repo folder layout | M | 1 |
| F-IO-03 | Import: our page JSON, workspace zip, `.excalidraw` files, images | M | 1 |
| F-IO-04 | Export to `.excalidraw`; export PDF (all pages or one) | S | 3 |
| F-IO-05 | All imports validated and sanitized (see SEC-08) | M | 1 |

### 5.7 GitHub sync (optional add-on — see §3 principle 8)
Everything in this section is opt-in. All other features must work with no GitHub connection.

| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-GH-01 | "Connect GitHub" via GitHub App (user authorizes; selects repos on GitHub's own screen) | M | 2 |
| F-GH-02 | Repo picker listing **only** repos the user granted | M | 2 |
| F-GH-03 | Repo safety check (marker / fresh repo rule, see 10.4); refuse other repos | M | 2 |
| F-GH-04 | "Create new repo" opens GitHub's new-repo page (app never creates repos) | M | 2 |
| F-GH-05 | **Sync button** → preview of changes → one commit | M | 2 |
| F-GH-06 | "Open from GitHub": load workspaces from a linked repo | M | 2 |
| F-GH-07 | Conflict handling when the repo changed since last sync | M | 2 |
| F-GH-08 | Auto-generated workspace `README.md` with page list and thumbnails | M | 2 |
| F-GH-09 | Public-repo warning before first sync | M | 2 |
| F-GH-10 | Disconnect: clears tokens, links to GitHub uninstall page | M | 2 |
| F-GH-11 | Multiple workspaces in one repo, or one workspace per repo — user's choice | M | 2 |
| F-GH-12 | Version history from commits: list, preview, restore a page/workspace version | S | 4 |
| F-GH-13 | Visual diff between two versions of a page | C | 4 |
| F-GH-14 | "No-server mode": use a fine-grained personal access token instead of the GitHub App | C | 5 |

### 5.8 Presentation and productivity
| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-PR-01 | Presentation mode: frames as slides, next/previous, full screen | S | 4 |
| F-PR-02 | Command palette (Ctrl/Cmd+K) | S | 3 |
| F-PR-03 | Keyboard shortcuts help (`?`) | M | 1 |
| F-PR-04 | PWA: installable, works offline after first load | M | 1 |
| F-PR-05 | Autosave locally (debounced ≤ 1 s); "Saved locally" indicator | M | 1 |
| F-PR-06 | Storage usage indicator and "request persistent storage" prompt | S | 1 |

### 5.9 Later (not in v1)
- Real-time collaboration (Yjs + relay) — needs a server; violates "no backend", so only as opt-in.
- AI features with the user's own API key, called directly from the browser.
- Branches as "drafts".

---

## 6. Tech stack

Verify current stable versions at install time and pin them exactly.

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict mode) | `noImplicitAny`, `strictNullChecks` |
| UI | React 18+ | |
| Build | Vite | |
| Canvas | `@excalidraw/excalidraw` (MIT) | Self-host its fonts/assets (`window.EXCALIDRAW_ASSET_PATH`); never load from its default CDN |
| Mermaid → canvas | `@excalidraw/mermaid-to-excalidraw` + `mermaid` | Phase 3 |
| Auto-layout | `elkjs` (or `dagre`) | Phase 3 |
| State | `zustand` | Keep it simple |
| Local DB | IndexedDB via `dexie` | |
| Validation | `zod` | All imported/remote data |
| Markdown | `react-markdown` + `remark-gfm` + `rehype-sanitize` | No raw HTML |
| Sanitizing SVG/HTML | `dompurify` | |
| Code highlighting | `shiki` or `highlight.js` | Bundle only needed languages |
| OCR | `tesseract.js` | Self-host worker, core WASM and `eng.traineddata` |
| GitHub API | `@octokit/rest` (or plain `fetch`) | Only `api.github.com` |
| Zip | `fflate` | |
| PWA | `vite-plugin-pwa` | |
| Server function | Cloudflare Pages Functions (TypeScript) | Auth token exchange only |
| Unit/component tests | Vitest + Testing Library | |
| E2E tests | Playwright (Chromium, Firefox, WebKit) | |
| GitHub mock | MSW (Mock Service Worker) with an in-memory fake git repo | See `03-TEST-SCENARIOS.md` |
| Accessibility tests | `@axe-core/playwright` | |
| Lint/format | ESLint + Prettier | |

---

## 7. Architecture

```
┌──────────────────────────── User's browser ────────────────────────────┐
│                                                                        │
│  React UI ── Excalidraw canvas ── Notes panel ── Sidebar/Search        │
│      │                                                                 │
│  App state (zustand)                                                   │
│      │                                                                 │
│  Local store (IndexedDB / Dexie)  ◄── autosave, works offline          │
│      │                                                                 │
│  Serializer ── produces the repo file layout (section 9)               │
│      │                                                                 │
│  Sync engine ── path guard ── GitHub client ───────────────┐           │
│                                                            │           │
└────────────────────────────────────────────────────────────┼───────────┘
                │ login only                                 │ user's token,
                ▼                                            ▼ selected repos only
   Our origin: /api/auth/* (Cloudflare Pages Function)    api.github.com
   - holds the GitHub App client secret                   (user's own
   - swaps login code for tokens                           rate limit)
   - stores nothing, logs nothing
```

### 7.1 Source layout
```
/
├── docs/                      # these specs + PROGRESS.md, DECISIONS.md, TEST-REPORT.md
├── public/
│   ├── _headers               # security headers (see 02-CONFIG-AND-DEPLOYMENT.md)
│   ├── excalidraw-assets/     # self-hosted fonts
│   └── ocr/                   # self-hosted tesseract worker, core, traineddata
├── functions/api/auth/        # login.ts, callback.ts, refresh.ts, logout.ts
├── src/
│   ├── app/                   # shell, routing, layout
│   ├── features/
│   │   ├── workspaces/
│   │   ├── pages/
│   │   ├── canvas/            # Excalidraw wrapper + extensions
│   │   ├── notes/
│   │   ├── media/             # paste, compress, EXIF strip, redact, OCR
│   │   ├── search/
│   │   ├── io/                # import/export
│   │   └── github/            # auth client, repo picker, sync engine, path guard
│   ├── storage/               # Dexie schema + repositories
│   ├── format/                # file format types, zod schemas, serializer, migrations
│   ├── security/              # sanitizers, path guard, CSP-safe helpers
│   └── lib/                   # small shared utilities
├── tests/
│   ├── unit/
│   ├── e2e/                   # Playwright, one file per persona + security + privacy
│   ├── fixtures/              # sample images, malicious files, sample repos
│   └── mocks/github/          # MSW handlers + in-memory fake git
└── .github/workflows/         # CI
```

---

## 8. Local data model (IndexedDB)

```ts
// Dexie tables
workspaces: { id, name, slug, createdAt, updatedAt, pageOrder: string[] }
pages:      { id, workspaceId, title, slug, tags: string[], createdAt, updatedAt,
              canvas: CanvasData, notesMarkdown: string, ocrText: string }
assets:     { hash /* sha256 hex */, mimeType, blob: Blob, width, height, byteSize }
links:      { workspaceId, repoOwner, repoName, branch, installationId,
              lastSyncedCommitSha, lastSyncedBlobShas: Record<path, gitBlobSha> }
settings:   { key, value }
```

- Autosave: debounce ≤ 1 s after any change.
- `updatedAt` changes only when content changes (not on view changes like zoom/scroll).
- Deleting a workspace locally never deletes anything on GitHub. Deleting a *page* is synced as a deletion of that page folder on the next sync (shown in the preview).
- Call `navigator.storage.persist()` on first workspace creation; show usage from `navigator.storage.estimate()`.

---

## 9. Repository file format (the portable format)

### 9.1 Layout (identical in every repo)
```
<repo root>/
├── .whiteboard/
│   └── repo.json                  # marker
├── README.md                      # created only if the repo had none (never modified afterwards)
└── workspaces/
    └── <workspace-slug>/
        ├── workspace.json
        ├── README.md              # auto-generated, overwritten on each sync
        └── pages/
            └── <page-slug>/
                ├── page.json
                ├── preview.svg     # thumbnail for GitHub browsing
                └── assets/
                    └── <sha256>.webp
```

### 9.2 Files
```ts
// .whiteboard/repo.json
{ "app": "<APP_ID>", "formatVersion": 1, "createdAt": "ISO-8601" }

// workspaces/<ws>/workspace.json
{ "formatVersion": 1, "id": "uuid", "name": "System Design Prep",
  "createdAt": "...", "updatedAt": "...",
  "pages": [ { "id": "uuid", "slug": "load-balancers", "title": "Load Balancers" } ] }  // ordered

// workspaces/<ws>/pages/<page>/page.json
{ "formatVersion": 1, "id": "uuid", "title": "Load Balancers", "tags": ["networking"],
  "createdAt": "...", "updatedAt": "...",
  "canvas": {
    "elements": [ /* Excalidraw elements */ ],
    "appState": { "viewBackgroundColor": "#ffffff", "gridSize": null },
    "files": { "<excalidrawFileId>": { "asset": "assets/<sha256>.webp", "mimeType": "image/webp" } }
  },
  "notes": { "markdown": "..." },
  "ocr": { "<sha256>": "extracted text" },
  "links": [ { "elementId": "...", "targetPageId": "uuid" } ] }
```

### 9.3 Rules
- **Slugs:** lowercase `a-z0-9-`, max 60 chars, derived from the name; on collision append `-2`, `-3`. Renaming a page renames its folder in the next sync (shown as a move in the preview).
- **Deterministic JSON:** stable key order, 2-space indent, trailing newline. Same content ⇒ same bytes ⇒ no noise commits.
- **No image data inside JSON.** Images always live in `assets/` as files.
- **`formatVersion`** increments on breaking changes; `src/format/migrations/` upgrades older files on load.
- **Portability:** a single page folder, copied anywhere, is importable on its own.

---

## 10. GitHub integration

### 10.1 Auth model: GitHub App (not OAuth App)
- Repository permissions: **Contents: Read & write**, **Metadata: Read** (mandatory). **Nothing else.** No account permissions (no email).
- Installed by the user on **"Only select repositories"**.
- User access tokens expire after **8 hours**; refresh tokens rotate on each use.
- Setup steps are in `02-CONFIG-AND-DEPLOYMENT.md`.

### 10.2 Login flow
1. User clicks **Connect GitHub** → browser goes to `/api/auth/login`.
2. Function creates `state` (+ PKCE verifier if GitHub supports it; verify in docs), stores them in a short-lived `HttpOnly; Secure; SameSite=Lax` cookie, redirects to `https://github.com/login/oauth/authorize?client_id=…&redirect_uri=…&state=…`.
3. GitHub redirects to `/api/auth/callback?code=…&state=…`. Function checks `state`, exchanges `code` (with client secret) for tokens, stores the **refresh token** in an encrypted `HttpOnly; Secure; SameSite=Strict` cookie, redirects to the app.
4. App calls `POST /api/auth/refresh` to get a short-lived **access token** in the JSON response. The access token is kept **in memory only**.
5. Expired access token → call refresh again. Refresh fails → show "Reconnect GitHub".
6. If the user hasn't installed the app on any repo: show a button to `https://github.com/apps/<APP_SLUG>/installations/new`.

### 10.3 Listing repos
- `GET /user/installations` → `GET /user/installations/{id}/repositories`. These return **only** repos the user granted.
- Show owner/name, private/public badge, and a safety status (10.4).

### 10.4 Repo safety check (before linking or writing)
Read **only** the root directory listing (`GET /repos/{o}/{r}/contents/`) and, if present, `.whiteboard/repo.json`.

| Repo state | Action |
|---|---|
| Has valid `.whiteboard/repo.json` | ✅ Allowed |
| Completely empty (no commits) | ✅ Allowed — initialise with marker via Contents API (Git Data API fails on empty repos) |
| Root contains only files from `{README.md, LICENSE, .gitignore, .gitattributes}` | ✅ Allowed — "fresh repo"; add marker in first sync |
| Anything else | ❌ Refuse: "This repo already contains other files. To protect your projects, choose an empty repo or create a new one." |

### 10.5 Sync algorithm (one commit per click)
1. **Preconditions:** online; valid token; workspace linked; repo passes 10.4.
2. Read repo metadata (`default_branch`, `private`). If public and not yet acknowledged → **public-repo warning** (F-GH-09).
3. `GET /repos/{o}/{r}/git/ref/heads/{branch}` → `headSha`.
4. If `headSha ≠ lastSyncedCommitSha`, fetch the remote tree for `workspaces/<ws>/`. If remote files under this workspace differ from `lastSyncedBlobShas` → **conflict flow** (10.6). Changes outside our paths are ignored (but preserved).
5. Serialize the local workspace into `{path → bytes}` (section 9).
6. Compute git blob SHA-1 for each file locally (`sha1("blob " + len + "\0" + bytes)`) and diff against the remote tree → added / modified / deleted / renamed.
7. Show the **Sync preview** (counts + list of files). Nothing is sent until the user clicks **Push**.
8. On Push:
   1. Run **every path through the path guard** (10.7). Any failure aborts the whole sync.
   2. `POST /git/blobs` for new/changed files (base64).
   3. `POST /git/trees` with `base_tree` = head commit's tree; entries only for changed paths; deletions use `sha: null`.
   4. `POST /git/commits` with `parents: [headSha]` and a message like `Update System Design Prep: 3 pages changed`.
   5. `PATCH /git/refs/heads/{branch}` with `force: false`. If rejected (remote moved) → abort, tell the user, offer to retry.
9. Save `lastSyncedCommitSha` and the new blob SHAs locally. Show "Synced ✓" with a link to the commit.

### 10.6 Conflicts
When the remote copy of this workspace changed since last sync (e.g., synced from another device):
- Show which pages differ.
- Per page: **Keep mine** / **Keep GitHub's** / **Keep both** (GitHub's becomes "<title> (from GitHub)").
- Never merge canvas content automatically in v1.

### 10.7 Path guard (`src/security/pathGuard.ts`)
`assertWritablePath(path, workspaceSlug)` must allow **only**:
- `.whiteboard/repo.json`
- `README.md` **only** when the repo has no README (creation, never overwrite)
- paths under `workspaces/<workspaceSlug>/`

…and must reject: absolute paths, `..` segments, backslashes, empty segments, `.git` anywhere, control characters, paths > 255 chars, and anything else. This function has 100% unit-test branch coverage, including the malicious fixtures in `03-TEST-SCENARIOS.md`.

### 10.8 Open from GitHub
- List `workspaces/*/workspace.json` in the linked repo; user picks one or more.
- Download page files and assets; validate everything (SEC-08); write to IndexedDB.
- If a local workspace with the same `id` has unsynced changes → ask: **Replace local** / **Keep local** / **Keep both**.

### 10.9 Limits
- Rate limit: 5,000 requests/hour per user token — sync uses few calls; show a clear message on 403/429 with reset time.
- Recursive tree listing can truncate for huge repos; handle `truncated: true` by walking subtrees.
- Warn if a single sync uploads > 50 MB, or the workspace exceeds 500 MB.

---

## 11. Security requirements (hard rules)

Each has a test in `03-TEST-SCENARIOS.md` (section "SEC").

| ID | Requirement |
|---|---|
| SEC-01 | GitHub App permissions exactly: Contents RW + Metadata R. No other repository, organization or account permission. |
| SEC-02 | The app never creates, deletes, renames or changes settings of repos; never touches branches other than the linked one; never force-pushes. |
| SEC-03 | Writes only paths allowed by the path guard (10.7). Reads only the root listing, `.whiteboard/`, and `workspaces/`. |
| SEC-04 | Refuses repos that fail the safety check (10.4). |
| SEC-05 | Client secret exists only as a Cloudflare encrypted environment variable. Never in the repo, the bundle, or logs. |
| SEC-06 | Access token in memory only. Refresh token only in an encrypted, `HttpOnly; Secure; SameSite=Strict` cookie. No tokens in `localStorage`, `sessionStorage`, IndexedDB, URLs or logs. |
| SEC-07 | All user-provided rich content is sanitized before rendering: Markdown (no raw HTML), SVG (DOMPurify, no scripts/event handlers/external refs), pasted HTML (converted to plain text or sanitized). |
| SEC-08 | All imported data (files, zips, repo content) is validated with zod schemas; size limits enforced; asset references must match `assets/<64 hex>.webp|png|jpg`; unknown fields dropped; remote image URLs never auto-loaded. |
| SEC-09 | Strict Content Security Policy and security headers on every response (see `02-CONFIG-AND-DEPLOYMENT.md`). No inline scripts. |
| SEC-10 | Only two network destinations: own origin and `api.github.com`. Enforced by CSP `connect-src` and an E2E network audit. |
| SEC-11 | No analytics, tracking, telemetry, third-party scripts, or CDN-loaded code. All dependencies bundled and pinned. |
| SEC-12 | OAuth `state` validated (and PKCE if supported). Callback URLs registered exactly. Auth endpoints check `Origin` and require `Content-Type: application/json` on POST. |
| SEC-13 | Images re-encoded on import (strips EXIF/GPS). |
| SEC-14 | Public-repo warning before first sync to a public repo. |
| SEC-15 | Disconnect clears all tokens (server cookie + memory) and revokes the token with GitHub; links to the GitHub uninstall page. |
| SEC-16 | Server functions never log request bodies, codes, tokens or cookies. |
| SEC-17 | Dependencies: lockfile committed; Dependabot enabled; `npm audit` (high/critical) fails CI; GitHub Actions pinned by commit SHA. |
| SEC-18 | Optional: warn before sync if text looks like a secret (API key / token patterns). |

---

## 12. Privacy commitments (shown in the app's Privacy page)

> - We have **no database** and **no user accounts**. Your boards are stored in your browser and, if you choose, in your own GitHub repo.
> - Our only server code exchanges a GitHub login code for a token. It **stores nothing and logs nothing**.
> - We can only access the GitHub repos **you select**, and we only write inside our own folders there.
> - We **never** read your other repositories, your email, or your organizations.
> - No analytics. No tracking. No cookies except the login cookie.
> - The code is open source: <link to repo>.

---

## 13. UI and UX

### 13.1 Screens
1. **Welcome:** "Name your workspace" input + Create (primary action); "Open from GitHub" and "Import file" (secondary); privacy note. No login step.
2. **Main layout:**
   - Left sidebar: workspace switcher, page list (reorderable), tags, search box, storage usage.
   - Top bar: page tabs, **Sync with GitHub** button (with state: not connected / unsynced changes / synced), export menu, settings, theme. When not connected, the button reads **Save to GitHub**, is visually secondary, and shows no warning badge.
   - Centre: Excalidraw canvas.
   - Right: notes panel (collapsible).
3. **Sync dialog:** connect → pick repo (with safety status) → preview → push → result.
4. **Settings:** GitHub connection, disconnect, theme, storage, privacy page, keyboard shortcuts.
5. **History (phase 4):** commit list for a page → preview → restore.

### 13.2 Keyboard shortcuts (in addition to Excalidraw's)
| Shortcut | Action |
|---|---|
| Ctrl/Cmd+K | Command palette |
| Ctrl/Cmd+Shift+F | Search all pages |
| Ctrl/Cmd+Alt+N | New page |
| Ctrl/Cmd+Alt+↑/↓ | Previous/next page |
| Ctrl/Cmd+Shift+S | Open Sync dialog |
| Ctrl/Cmd+\ | Toggle notes panel |
| ? | Shortcuts help |

Check none conflict with Excalidraw or browser defaults.

### 13.3 Accessibility
Keyboard reachable UI, visible focus, ARIA labels on icon buttons, colour contrast WCAG AA, `prefers-reduced-motion` respected. Axe has no serious/critical violations.

### 13.4 Responsiveness
Usable at 1280×800 desktop, 1024×768 tablet (touch + stylus), and readable (view-only acceptable) at 390×844 phone.

---

## 14. Non-functional requirements

| Area | Target |
|---|---|
| First load (desktop, cached off) | < 3 s on a fast 4G profile; initial JS < 1.5 MB gzip (lazy-load Mermaid, OCR, ELK) |
| Canvas | Smooth with 2,000 elements and 50 images on one page |
| Autosave | ≤ 1 s debounce; no lost work after a tab crash/reload |
| Offline | Full editing offline after first visit (PWA) |
| Browsers | Latest Chrome, Edge, Firefox, Safari |
| Sync | Workspace with 30 pages / 100 images syncs in < 60 s on broadband |

---

## 15. Phased roadmap (agents execute in order)

Each phase ends with its **Definition of Done (DoD)**: `npm run verify` green + listed scenarios passing + docs updated.
The authoritative list of scenario IDs per phase is the **Phase gates** table in `03-TEST-SCENARIOS.md` §11; the DoD lines below summarise it. (Security scenario IDs there are `SEC-T01…SEC-T17`; each maps to the `SEC-*` requirements in section 11.)

### Phase 0 — Scaffold and guardrails
- [ ] Vite + React + TS strict; ESLint + Prettier; Vitest; Playwright with 3 browsers
- [ ] Install Karpathy guidelines (0.1); create `CLAUDE.md` with section 0.2 rules
- [ ] `docs/` with these three specs, `PROGRESS.md`, `DECISIONS.md`, `TEST-REPORT.md`
- [ ] `public/_headers` with CSP (from config doc); self-hosting folders for fonts/OCR
- [ ] `npm run verify` script = lint + typecheck + unit + e2e
- [ ] CI workflow, Dependabot (from config doc)
- [ ] E2E **network audit** helper (fails on any request to a non-allowed host)
- [ ] MSW GitHub mock skeleton with in-memory fake git repo
- **DoD:** empty app loads; CI green; network-audit test passes; CSP active in `wrangler pages dev`.

### Phase 1 — Local whiteboard MVP
- [ ] F-WS-01..03, F-WS-08, F-CV-01..08, F-DG-01..02, F-NT-01..04, F-MD-01..03, F-MD-08, F-IO-01..03, F-IO-05, F-PR-03..06
- **DoD:** scenarios **P1-01…P1-06**, **P2-01…P2-03**, **P3-01…P3-03**, **SEC-07, SEC-08, SEC-10, SEC-11, SEC-13**, **NF-01…NF-04**, **EC-09** (no-GitHub use) pass.

### Phase 2 — GitHub sync
- [ ] Pages Functions: login, callback, refresh, logout
- [ ] F-GH-01..11; path guard; safety check; sync engine; conflicts; open from GitHub
- **DoD:** all **GH-*** scenarios + **P1-07, P2-06, P3-04…P3-07** + **SEC-01…SEC-06, SEC-12, SEC-14…SEC-16** pass against the mock; manual live smoke test (config doc §9) passed by a human.

### Phase 3 — Productivity features
- [ ] F-WS-04, F-WS-06, F-WS-07, F-DG-03..08, F-MD-04..07, F-IO-04, F-PR-02
- **DoD:** **P1-08…P1-10, P2-04, P2-05, P2-07, P3-08** pass; performance budget still met.

### Phase 4 — History and presentation
- [ ] F-WS-05, F-CV-09, F-GH-12, F-GH-13, F-PR-01
- **DoD:** **P2-08, P2-09, P3-09, P3-10** pass.

### Phase 5 — Hardening and launch
- [ ] Full security review against section 11; fix findings
- [ ] Accessibility pass; performance pass; Privacy page; README for users; contribution guide
- [ ] Optional F-GH-14 (no-server PAT mode), SEC-18
- [ ] Production deploy (config doc)
- **DoD:** every scenario in `03-TEST-SCENARIOS.md` passes; release checklist in config doc completed.

---

## 16. Testing strategy (summary)
Details, personas and every scenario are in `03-TEST-SCENARIOS.md`.
- **Unit:** format/serializer, slugs, path guard, git blob SHA, sanitizers, zod schemas, migrations, sync diffing.
- **Component:** sidebar, notes, sync dialog states.
- **E2E (Playwright):** one spec file per persona, plus security, privacy/network, offline, accessibility and performance specs.
- **GitHub:** always mocked in automated tests (MSW + fake git). Real GitHub only in the human-run live smoke test.

---

## 17. Coding conventions
- Small modules with a single job; features don't import from each other's internals.
- All external data passes through zod before use.
- No `any` except at typed library boundaries, with a comment.
- Errors shown to users are plain language with a next step ("Reconnect GitHub", "Choose another repo").
- Conventional commit messages (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).
- No commented-out code; no TODOs without an entry in `docs/PROGRESS.md`.

---

## 18. Open decisions (human to decide; agents use placeholders)
| # | Decision | Placeholder |
|---|---|---|
| D1 | App name (used in UI, GitHub App name, marker `app` field) | `APP_NAME = "Whiteboard"`, `APP_ID = "whiteboard-app"` in `src/config.ts` |
| D2 | Custom domain or `*.pages.dev` | `*.pages.dev` |
| D3 | Whether cloud icon libraries are included (license check) | Excluded until approved |
| D4 | Whether real-time collaboration is ever added | Not planned |
| D5 | Whether to offer no-server PAT mode (F-GH-14) | Phase 5, optional |

---

## 19. Decisions already made (don't revisit)
| Decision | Reason |
|---|---|
| Build on Excalidraw (MIT), not from scratch | Months of canvas work saved; license is free for any use |
| GitHub **App**, not OAuth App | OAuth `repo` scope would expose all private repos |
| One repo can hold many workspaces; users may also use separate repos | User choice; same folder layout everywhere |
| Page = folder; images inside the page folder | Pages are self-contained and portable |
| App never creates repos | Creating repos needs Administration permission, which can also delete repos |
| **GitHub is optional, never required** (v1.1, human decision 2026-12-03) | The whiteboard must be fully useful on its own; GitHub is how users choose to save off-device, not a gate |
| Manual Sync button with preview; no background sync | User control, clean history, low API usage |
| Hosting: Cloudflare Pages + Pages Functions (free) | Needs a server function for login and custom security headers; GitHub Pages can't do either |
| Source code in a public GitHub repo | Free CI, free security tooling, verifiable privacy promises |
