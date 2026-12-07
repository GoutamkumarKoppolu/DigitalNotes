# Contributing

Thanks for helping. The app lives in [`whiteboard-app/`](whiteboard-app/). Read these first:

- [`docs/01-PROJECT-SPEC.md`](whiteboard-app/docs/01-PROJECT-SPEC.md): what the app does and
  the rules it must keep (security rules in §11 are hard requirements).
- [`docs/02-CONFIG-AND-DEPLOYMENT.md`](whiteboard-app/docs/02-CONFIG-AND-DEPLOYMENT.md): setup,
  GitHub App and Cloudflare configuration.
- [`docs/03-TEST-SCENARIOS.md`](whiteboard-app/docs/03-TEST-SCENARIOS.md): every scenario a
  change must keep passing.
- [`whiteboard-app/CLAUDE.md`](whiteboard-app/CLAUDE.md): coding rules (the smallest complete
  change; no extras nobody asked for).

## Set up

You need Node.js 22 (see `.nvmrc`) and npm.

```bash
cd whiteboard-app
npm ci
npx playwright install --with-deps   # browsers for the end-to-end tests
npm run dev                          # UI only, http://localhost:5173
npm run dev:full                     # with the auth functions and security headers, http://localhost:8788
```

`npm run dev:full` needs a `.dev.vars` file (see `.dev.vars.example` and the config doc §5). The
whiteboard works without it; only "Save to GitHub" needs it.

## Before you open a pull request

```bash
npm run verify
```

This runs lint, the CI checks, typecheck, unit tests with coverage, the production build, the
bundle and network scans, and the end-to-end tests in Chromium, Firefox and WebKit. It must be
green.

## Rules that are not up for debate

1. **No new network destinations.** The app may talk only to its own origin and
   `https://api.github.com`. No CDNs, web fonts, analytics, error reporting or AI APIs.
2. **No analytics, telemetry or tracking**, ever.
3. **Don't weaken a security rule** (CSP, path guard, repo safety check, token handling) to make
   something work. Open an issue instead.
4. **Exact dependency versions** (no `^` or `~`). New dependencies must be MIT, Apache-2.0, BSD
   or ISC licensed, and `npm audit` must stay clean.
5. **Every feature has tests.** Add or update the matching scenario in `03-TEST-SCENARIOS.md`.
   Never use `.skip`, `.only` or retries to get a test green.
6. **GitHub Actions are pinned to a full commit SHA** (`npm run check:ci` checks this).

## Commits and pull requests

- Use [conventional commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`,
  `test:`, `chore:`.
- Keep a pull request to one change. Say which scenarios it covers.
- Record any decision the spec doesn't cover in `docs/DECISIONS.md`, and update
  `docs/PROGRESS.md`.

## Reporting security issues

Please don't open a public issue. Use GitHub's private "Report a vulnerability" button on the
repo.
