# Test report — 2026-12-04 — uncommitted (Phase 0)

## Summary
- verify: ✅   unit: 16 passed   e2e: 6 passed (2 tests × chromium/firefox/webkit)
- `npm audit`: 0 vulnerabilities
- coverage: thresholds not yet enforced (no app code under `src/format`, `src/security`, `src/features/github` yet)

## Phase 0 gate
| Item | Status | Notes |
|---|---|---|
| Network audit fixture | ✅ | `tests/e2e/fixtures.ts`; `isAllowedUrl` unit-tested (10 cases) |
| Dialog / console guards | ✅ | auto fixtures on every E2E test |
| CSP active in `wrangler pages dev` | ✅ | `smoke.spec.ts` asserts exact header values; foreign `fetch` blocked |
| Fake GitHub smoke test | ✅ | `tests/unit/fakeGitHub.test.ts` (6 tests) |
| CI green | ⏳ | needs the human to push to GitHub |

## Live smoke test (human, staging)
- Not applicable until Phase 2.

## Known issues / blockers
- None blocking. Windows lowercase-drive Vitest quirk documented in PROGRESS.md.
