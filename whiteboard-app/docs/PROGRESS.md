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

## Next: Phase 3 — productivity features
Tags + filter (F-WS-04), global search incl. OCR (F-WS-06, F-MD-07), templates (F-WS-07, F-DG-08), Mermaid → diagram (F-DG-03), auto-layout (F-DG-04), crop / annotate / redact (F-MD-04..06), `.excalidraw` + PDF export (F-IO-04), command palette (F-PR-02). The F-DG-05/06 shape libraries are already done.

## Known follow-ups
- **Windows dev note:** if VS Code opened the folder as `d:\…` (lowercase drive), Vitest loads itself twice and fails. Run from `D:\…`.
- Remove the `overrides` in `package.json` (`ws`, `nanoid`, `lodash-es`, `katex`) once upstream ships fixed versions.
- Licence check script for the browser bundle (today: manual scan; all direct deps permissive).
- Browser support is tested with Playwright's Chromium/Firefox/WebKit builds. Offline, tablet and perf scenarios run on Chromium only (DECISIONS 2026-12-04).
