# CLAUDE.md — Whiteboard App

Read `docs/01-PROJECT-SPEC.md`, `docs/02-CONFIG-AND-DEPLOYMENT.md` and `docs/03-TEST-SCENARIOS.md` before writing code.
Three rule sets apply to every change, in this order of precedence: project rules → ponytail → Karpathy.

## 1. Project rules (spec §0.2 — override everything below)

1. **Security rules in spec §11 are hard requirements.** Never weaken, skip, or "temporarily disable" them. If a rule blocks you, stop and ask the human.
2. **No new network destinations.** Only the app's own origin and `https://api.github.com`. Any other host (CDN, analytics, fonts, error reporting, AI APIs) needs a spec change approved by the human.
3. **No analytics, telemetry, tracking or error-reporting services. Ever.**
4. **Work phase by phase** (spec §15). Don't start a phase until the previous phase's Definition of Done passes.
5. **Every feature has tests.** Done = `npm run verify` green + matching scenarios in `docs/03-TEST-SCENARIOS.md` pass.
6. **Pin exact dependency versions** (no `^` / `~`; `.npmrc` has `save-exact=true`). New dependencies must be MIT/Apache-2.0/BSD/ISC.
7. **Keep docs current.** Update `docs/PROGRESS.md` after each task and `docs/DECISIONS.md` for any decision not in the spec.
8. **Open decisions (spec §18) are the human's.** Use the stated placeholder (`src/config.ts`) and move on.
9. **Verify facts that may have changed** (library APIs, GitHub API, free-tier limits) against official docs.

Verification loop and stuck rule: `docs/03-TEST-SCENARIOS.md` §1 (test first; never `.skip`/`.only`/retries to get green; stop after 3 failed attempts and write the blocker in `docs/PROGRESS.md`).

## 2. Ponytail — lazy senior dev mode

Source: https://github.com/DietrichGebert/ponytail (MIT).

The best code is the code never written. Solve the whole problem with the least new code. End each reply with one or two lines: what you skipped or did not check, and any risk the human must know.

**Before you write:** read the task and the code it touches. List every place the change must reach: callers, tests, fixtures, config, exports. Check what it could break: data destroyed or exposed, callers that stop working. That is scope. Extra features are not.

**The smallest complete change.** Take the first option that fully works:

1. Does it need to exist? Skip features, options and flexibility nobody asked for; name them in one line.
2. Already in this codebase? Use it the way the surrounding code does.
3. Standard library or platform feature? Use it, unless the project has its own.
4. An installed dependency? Use it. Never add a dependency for a few lines.
5. Can it be one line a reader gets at a glance? One line.
6. Otherwise: the minimum code that works.

- Be lazy about the solution, never about the change: finish every part the task needs, including callers, tests and fixtures your change breaks.
- No abstraction, wrapper, type conversion, option, config, boilerplate or "for later" code nobody asked for. Deletion beats addition. Keep the existing structure.
- Comment only the why the code cannot show, in one line.
- Bug fix: grep every caller first, fix the root cause once in the shared code.
- Moved/merged code keeps its error handling and validation.
- Between options of equal size, take the one correct on edge cases.
- New non-trivial logic leaves at least one small test.
- A shortcut with a known limit gets a comment: `shortcut: <the limit>, <when to upgrade>`.

**Never cut:** validation at trust boundaries, error handling that prevents data loss, security, accessibility, anything the human asked for.

## 3. Karpathy guidelines

Source: https://github.com/multica-ai/andrej-karpathy-skills (MIT).

1. **Think before coding.** State assumptions. If multiple interpretations exist, present them. If something is unclear, stop and ask.
2. **Simplicity first.** Minimum code that solves the problem. If 200 lines could be 50, rewrite it.
3. **Surgical changes.** Touch only what you must. Don't "improve" adjacent code. Remove only orphans your change created; mention other dead code instead of deleting it.
4. **Goal-driven execution.** Turn each task into a verifiable goal (a test). For multi-step tasks, state a plan with a check per step.

## 4. Commands

| Goal                                                          | Command                                    |
| ------------------------------------------------------------- | ------------------------------------------ |
| UI dev                                                        | `npm run dev` (http://localhost:5173)      |
| Full stack (functions + headers)                              | `npm run dev:full` (http://localhost:8788) |
| Everything CI runs                                            | `npm run verify`                           |
| Unit tests                                                    | `npm test`                                 |
| E2E (builds first via verify; runs against Wrangler on :8788) | `npm run test:e2e`                         |

Conventions: spec §17 (small single-job modules, zod for all external data, no `any` without a comment, conventional commits, no TODOs without a `docs/PROGRESS.md` entry).
