# Test report — 2026-12-07 — Phases 3–5 (branch `phase-3-productivity`)

## Summary
- lint, `check:ci`, typecheck: ✅
- unit: 181 passed (21 files); coverage thresholds met (global 80/75; format, security, github 95/90; path guard 100/100)
- build, `check:dist` (bundle sentinel + network/host scan): ✅
- e2e, Windows, local:
  - Chromium: full suite ✅
  - WebKit: full suite ✅
  - Firefox: smoke, security and privacy set ✅
  - perf: ✅
- CI (Linux) runs the full suite on all three browsers.
- `npm audit`: 0 vulnerabilities

## Phase gates
| Phase | Scenarios | Status |
|---|---|---|
| 0 | Network audit, guards, fake GitHub, CI | ✅ |
| 1 | P1-01…06, P2-01…03, P3-01…03, SEC-T06/07/09/10/12, NF-01…04, EC-01…03, EC-09 | ✅ |
| 2 | GH-01…16, AUTH-01…08, P1-07, P2-06, P3-04…07, SEC-T02…05/08/11/13…15, EC-04…07 | ✅ against the mock; **live smoke test pending (human)** |
| 3 | P1-08…10, P2-04/05/07, P3-08, EC-08 | ✅ |
| 4 | P2-08, P2-09, P3-09, P3-10 | ✅ |
| 5 | SEC-T01 (manifest + `check:ci`), SEC-T16 (`check:ci`, `npm audit` in CI), SEC-T17 (unit + E2E), NF-05 (E2E), Privacy page (E2E) | ✅; release checklist and production deploy pending (human) |

## Security review (spec §11)
An independent read-only audit found no critical issues. Fixes and the two low-risk items left open are listed in `PROGRESS.md` (Phase 5) and `DECISIONS.md`.

## Live smoke test (human, staging)
- Not run yet. Needs the GitHub Apps and Cloudflare Pages set up (config doc §4–§6, §9.1).

## Known issues
- **Windows only:** Firefox hangs under parallel load. Locally, Firefox runs a subset, and the projects run one after another. CI on Linux runs everything.
- **Flaky runs:**
  - Three Firefox timeouts (P2-01…03) passed when rerun on their own.
  - The WebKit connect-flow race was fixed in the tests (`connectViaGitHub`).
