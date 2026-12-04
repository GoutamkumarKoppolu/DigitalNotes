# Progress

## Phase 0 — Scaffold and guardrails (in progress)
| Item | Status |
|---|---|
| Vite + React + TS strict; ESLint + Prettier; Vitest; Playwright (3 browsers) | done |
| Karpathy + ponytail guidelines and spec §0.2 rules in `CLAUDE.md` | done |
| `docs/`: specs, PROGRESS, DECISIONS, TEST-REPORT | done |
| `public/_headers` CSP; `public/excalidraw-assets/`, `public/ocr/` | done |
| `npm run verify` = lint + typecheck + unit + build + e2e | done |
| CI workflow (actions pinned by SHA), Dependabot (repo root `.github/`) | done |
| E2E guards: network audit, dialog guard, console guard (`tests/e2e/fixtures.ts`) | done |
| MSW fake GitHub with in-memory git (`tests/mocks/github/fakeGitHub.ts`) + smoke test | done |
| Production build refuses `VITE_E2E_MOCK_GITHUB` (`vite.config.ts`) | done |

**Still needs a human (Phase 0 DoD):** push to GitHub so CI runs. Turn on Dependabot, secret scanning and CodeQL in repo settings (config doc §3).

## Next: Phase 1 — Local whiteboard MVP
The expanded flowchart shape set comes first, followed by the system-design library (see DECISIONS 2026-12-03).

## Verification status (2026-12-03)
- lint ✅ · typecheck ✅ · unit 16/16 ✅ · build ✅ (initial JS 68.5 KB gzip) · `npm audit` 0 vulnerabilities ✅
- e2e 6/6 ✅ (chromium, firefox, webkit) against `wrangler pages dev` over HTTPS — **`npm run verify` green**

## Known follow-ups
- **Windows dev note:** if VS Code opened the folder as `d:\…` (lowercase drive), Vitest loads itself twice and every suite fails with `Cannot read properties of undefined (reading 'config')`. Run from a `D:\…` path (e.g. `cd D:\Ideas\DigitalNotes\whiteboard-app`). This only affects local Windows runs, not CI.
- Add a licence check script, so CI fails if a non-permissive licence ever reaches the browser bundle (see DECISIONS 2026-12-03).
- Remove the `ws` override from `package.json` once miniflare ships a patched `ws`.
- Fake GitHub stores trees flat. Add real `truncated` tree walking when the `huge-tree.json` fixture is written (Phase 2).
- Browser-side MSW wiring (service worker under `VITE_E2E_MOCK_GITHUB`) is Phase 2, when the app first calls GitHub.
