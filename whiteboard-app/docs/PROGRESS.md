# Progress

## Phase 0 — Scaffold and guardrails ✅
Vite + React + TS strict, ESLint/Prettier, Vitest, Playwright (3 browsers), CSP `_headers`, network/dialog/console guards, MSW fake GitHub, CI (actions pinned by SHA), Dependabot. **CI green on `main`.**

## Phase 1 — Local whiteboard MVP ✅ (verified locally; CI on PR #3)
| Features | Status |
|---|---|
| F-WS-01..03, F-WS-08 workspaces, pages (add/rename/duplicate/delete/reorder), multi-tab lock | done |
| F-CV-01..08 canvas (Excalidraw), dark mode, frames | done |
| F-DG-01..02 connectors + expanded shape library (~120 shapes, incl. system design / UML / ER / network ahead of Phase 3) | done |
| F-NT-01..04 notes (sanitized Markdown, checklists, highlighting), sticky notes | done |
| F-MD-01..03, F-MD-08 paste/drop/pick, WebP re-encode, SHA-256 dedupe, size limits | done |
| F-IO-01..03, F-IO-05 export PNG/SVG/JSON/zip, validated imports | done |
| F-PR-03..06 shortcuts help, offline PWA, autosave, storage indicator | done |

## Phase 2 — GitHub sync (code complete; human steps pending)
| Item | Status |
|---|---|
| Pages Functions: login (PKCE), callback, refresh, logout; encrypted cookies; headers middleware | done, AUTH-01…08 |
| Path guard (100% branch coverage), repo safety check, sync engine, conflicts, open from GitHub | done |
| F-GH-01..11 UI: connect, repo picker, create-repo link, preview, push, README, public warning, disconnect, multi-workspace repos | done |
| GH-01…16, P1-07, P2-06, P3-04…07, SEC-T02…05, T08, T11, T13…T15, EC-04…07 | covered by unit + E2E tests |

**Needs a human before Phase 2 is formally done (config doc §4–§6, §9.1):**
1. Register the dev and prod GitHub Apps: Contents RW + Metadata R, webhook off, no private key.
2. Create the Cloudflare Pages project and set `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` (encrypted), `COOKIE_ENCRYPTION_KEY` (encrypted), `APP_ORIGIN`, `VITE_GITHUB_APP_SLUG`.
3. Run the live smoke test on `staging` and record it in `TEST-REPORT.md`.

## Phase 3 — Productivity ✅ (verified locally)
| Features | Status |
|---|---|
| F-WS-04 tags + filter, F-WS-06 global search (notes, canvas text, image text), F-WS-07 / F-DG-08 nine templates | done |
| F-DG-03 Mermaid → diagram (Excalidraw's dialog), F-DG-04 auto-layout (dagre), F-DG-05/06 shape libraries (done in Phase 1) | done |
| F-MD-04 crop (Excalidraw native), F-MD-05 annotations, F-MD-06 destructive redaction, F-MD-07 local OCR in a worker | done |
| F-IO-04 .excalidraw + PDF export, F-PR-02 command palette | done |
| Scenarios P1-08…P1-10, P2-04, P2-05, P2-07, P3-08, EC-08 | E2E |

## Phase 4 — History and presentation ✅ (verified locally)
| Features | Status |
|---|---|
| F-WS-05 page links + backlinks, F-CV-09 laser pointer (Excalidraw's, not saved) | done |
| F-GH-12 version history (list, read-only preview, restore), F-GH-13 visual diff | done |
| F-PR-01 presentation mode from frames | done |
| Scenarios P2-08, P2-09, P3-09, P3-10 | E2E |

## Phase 5 — Hardening and launch (code complete; human steps pending)
| Item | Status |
|---|---|
| Security review against §11 (independent read-only audit; findings below) | done |
| SEC-18 / SEC-T17 secret warning in the sync preview | done, unit + E2E |
| NF-05 storage full: "Not saved" state, banner, in-memory page download, retry on next change | done, E2E |
| Privacy page (§12) from Welcome, More menu and palette | done, E2E |
| SEC-T01 `docs/github-app-permissions.json`; SEC-T16 `npm run check:ci` (in `verify`) | done |
| User README and CONTRIBUTING (repo root) | done |
| F-GH-14 no-server PAT mode | not built: open decision D5 (human) |
| Production deploy, live smoke test, release checklist (config doc) | human |

**Security review fixes:** public-repo warning re-checked on every sync, including workspaces opened from GitHub and repos made public later (SEC-14). Disconnect reports when GitHub could not confirm the revoke (SEC-15). Repo trees are walked folder by folder with no recursive listing (SEC-03), and oversized files are refused before download (SEC-08). One shared token refresh, so rotating refresh tokens can't log the user out. Remote images in Markdown are shown as text (SEC-08). Mock builds are refused on any Cloudflare Pages build. Page titles are included in the secret scan.

**Also fixed:** Esc in full screen now ends a presentation. Browsers keep Esc to leave full screen, and WebKit's E2E run caught it.

**Review findings left open (low risk, recorded):**
- Images that come from zips or GitHub are hash-checked but not re-encoded or magic-byte-checked. Images imported locally are always re-encoded.
- The "empty repo" safety status treats any 404 on `contents/` as empty. A stricter check would confirm with `git/ref` (409 "Git Repository is empty").

## 2026-12-07 · Libraries, cloud shapes, Mermaid cheat sheet
28 system-design and flowchart community libraries are bundled behind "Browse libraries" (logo sets skipped). There are 80 cloud-service shapes with generic, AWS, Azure and Google Cloud names. The Mermaid cheat sheet has a Try it button per example. See DECISIONS 2026-12-07. To refresh the libraries: `npm run libraries`, after reviewing any additions to `scripts/community-libraries.json`.

## 2026-12-07 · Repo access without tab juggling
"Give InkVault access" now opens GitHub in the same tab, and GitHub returns the user to the dialog. A single new repo goes straight to the push preview. "Create new repo" opens GitHub's form filled in. The repo list refreshes when the user comes back to the tab. See DECISIONS 2026-12-07. **Human step:** in both GitHub Apps, turn off "Request user authorization (OAuth) during installation", set the Setup URL, and turn on "Redirect on update" (config doc table).

## 2026-12-09 · GitHub buttons in the top bar; README guide
The top bar shows Connect GitHub when signed out, and Save to GitHub plus Disconnect GitHub when signed in. Open from GitHub skips the repo list when there is only one boards repo. The root README links the live site (https://inkvault-5bw.pages.dev/) and explains workspaces, pages and the repo layout. See DECISIONS 2026-12-09. Tests: GH-13b (E2E), GH-17 (in P3-06 and P3-07), and a unit test for the connected flag.

## Next (human)
Decide D1 (name), D2 (domain) and D5 (PAT mode). Register the GitHub Apps, set up Cloudflare Pages, run the live smoke test (config doc §9.1), complete the release checklist, deploy to production. Add a LICENSE file (package.json says MIT; the copyright holder is yours to name).

## Known follow-ups
- **Windows dev note:** if VS Code opened the folder as `d:\…` (lowercase drive), Vitest loads itself twice and fails. Run from `D:\…`.
- Remove the `overrides` in `package.json` (`ws`, `nanoid`, `lodash-es`, `katex`) once upstream ships fixed versions.
- Licence check script for the browser bundle (today: manual scan; all direct deps permissive).
- Browser support is tested with Playwright's Chromium/Firefox/WebKit builds. Offline, tablet and perf scenarios run on Chromium only (DECISIONS 2026-12-04).
