# Whiteboard App — Configuration and Deployment Guide

> **Companion files:** `01-PROJECT-SPEC.md` (what to build) · `03-TEST-SCENARIOS.md` (how to verify).
> This file covers accounts, the GitHub App, secrets, local development, hosting, CI/CD and release.
> **Cost target: $0.** Everything below uses free tiers. A custom domain (~$10/year) is optional.
>
> ⚠️ Free-tier limits and console screens change. Steps were written from knowledge current to mid-2026 — check each provider's docs if a screen looks different.

**Who does what**
- 🧑 = a **human** must do this step (account sign-up, secrets, approvals). Agents must not create accounts, enter passwords, or handle secret values.
- 🤖 = an agent can do this step (files, code, config in the repo).

---

## 1. What gets deployed

```
GitHub (free)                                    Cloudflare Pages (free)
public repo: <you>/whiteboard-app  ── push ──►   build: npm run build → dist/
  ├─ app source (src/)                             serves static site (CDN)
  ├─ functions/api/auth/* ───────────────────►    runs as Pages Functions (same domain)
  └─ .github/workflows/ci.yml (tests on PRs)       secrets: encrypted env vars

Users' browsers ──► https://<project>.pages.dev  (site + /api/auth/*)
                └─► https://api.github.com       (their own token, their own repos)
```

| Piece | Service | Free tier (verify) |
|---|---|---|
| Source code, issues, CI | GitHub public repo + Actions | Unlimited Actions minutes for public repos |
| Static hosting | Cloudflare Pages | Unlimited bandwidth; ~500 builds/month; ~20,000 files/site; ~25 MiB/file |
| Login function | Cloudflare Pages Functions | ~100,000 requests/day; ~10 ms CPU per request (token exchange is mostly network wait) |
| Security scanning | Dependabot, secret scanning + push protection, CodeQL | Free for public repos |
| Users' data | Users' own GitHub repos | Free for users (private repos included) |

---

## 2. Prerequisites

🧑 Accounts (free):
- GitHub account (owner of the source repo and the GitHub App).
- Cloudflare account — no credit card needed for Pages.

🤖 Local tools:
- Node.js **LTS** (pin it in `.nvmrc`, e.g. `22`).
- Git.
- `npx wrangler` (Cloudflare CLI, installed as a dev dependency — don't install globally).
- Playwright browsers: `npx playwright install --with-deps`.

---

## 3. Source repository setup

🧑 Create a **public** repo, e.g. `whiteboard-app`.

🧑 In **Settings → Code security**, turn on:
- Dependabot alerts and security updates
- Secret scanning **and push protection**
- Code scanning (CodeQL, default setup)

🧑 In **Settings → Rules → Rulesets**, protect `main`:
- Require a pull request before merging
- Require status checks: `ci / verify`
- Block force pushes and deletions

🤖 Files the agent adds (see sections 7–8 for contents):
```
.nvmrc
.gitignore            # must include: node_modules, dist, .dev.vars, .env*, !.env.example, test-results, playwright-report
.env.example
.dev.vars.example
public/_headers
.github/workflows/ci.yml
.github/dependabot.yml
wrangler.toml         # optional; Pages projects can be configured in the dashboard
```

---

## 4. GitHub App registration

Create **two** apps so development can never affect production:

| App | Name | Used by |
|---|---|---|
| Dev | `<APP_NAME> (dev)` | localhost and the `staging` preview branch |
| Prod | `<APP_NAME>` | production site |

🧑 GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**

| Field | Dev value | Prod value |
|---|---|---|
| GitHub App name | `<APP_NAME> (dev)` | `<APP_NAME>` |
| Homepage URL | `http://localhost:8788` | `https://<project>.pages.dev` |
| Callback URL(s) | `http://localhost:8788/api/auth/callback` and `https://staging.<project>.pages.dev/api/auth/callback` | `https://<project>.pages.dev/api/auth/callback` (+ custom domain one, if any) |
| Expire user authorization tokens | ✅ **On** | ✅ **On** |
| Request user authorization (OAuth) during installation | ❌ **Off** (users sign in with **Connect GitHub**; with this on, the Setup URL below cannot be set) | ❌ **Off** |
| Enable Device Flow | ❌ Off | ❌ Off |
| Setup URL | `https://staging.<project>.pages.dev/` | `https://<project>.pages.dev/` |
| Redirect on update | ✅ **On** (after the user picks repos on GitHub, they come straight back to the app) | ✅ **On** |
| Webhook → Active | ❌ **Off** (we don't need webhooks) | ❌ **Off** |

**Permissions** — set exactly these, nothing else:

| Category | Permission | Access |
|---|---|---|
| Repository | **Contents** | **Read and write** |
| Repository | **Metadata** | Read-only (mandatory, auto-selected) |
| Organization | *(none)* | — |
| Account | *(none — not even Email)* | — |

| Field | Value |
|---|---|
| Where can this GitHub App be installed? | Dev: **Only on this account** · Prod: **Any account** |

After creating:
1. Note the **Client ID** and the **App slug** (from the public URL `github.com/apps/<slug>`).
2. Click **Generate a new client secret**. Copy it once into Cloudflare (section 6) / `.dev.vars` (section 5). **Never paste it into chat, code, issues or commits.**
3. **Do not generate a private key.** We only use user tokens; a private key would allow app-level access we don't need. If one was generated, delete it.
4. Optional: upload a logo and write a description that states the privacy promise.

> If you change permissions later, every user must re-approve. Keep the set minimal from day one.

---

## 5. Environment variables and secrets

### 5.1 Variables

| Name | Where | Secret? | Example / notes |
|---|---|---|---|
| `GITHUB_APP_CLIENT_ID` | Functions (server) | No | `Iv23li…` |
| `GITHUB_APP_CLIENT_SECRET` | Functions (server) | **Yes** | Only in Cloudflare encrypted vars / local `.dev.vars` |
| `COOKIE_ENCRYPTION_KEY` | Functions (server) | **Yes** | 32 random bytes, base64. Generate locally (below) |
| `APP_ORIGIN` | Functions (server) | No | `https://<project>.pages.dev` — used for redirect URIs and `Origin` checks |
| `VITE_GITHUB_APP_SLUG` | Frontend build | No | For the "Install on repos" link |
| `VITE_APP_NAME` | Frontend build | No | Display name |

Rules:
- Anything starting with `VITE_` ends up in the public JS bundle. **Never** put secrets in `VITE_*` variables.
- The client secret and cookie key exist **only** in Cloudflare (encrypted) and in each developer's local `.dev.vars` (gitignored).

Generate the cookie key (🧑, run locally):
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 5.2 Files
`.env.example` (committed, no real values):
```
VITE_APP_NAME=Whiteboard
VITE_GITHUB_APP_SLUG=your-app-slug-dev
```

`.dev.vars.example` (committed, no real values) — copy to `.dev.vars` (gitignored) and fill in:
```
GITHUB_APP_CLIENT_ID=
GITHUB_APP_CLIENT_SECRET=
COOKIE_ENCRYPTION_KEY=
APP_ORIGIN=http://localhost:8788
```

### 5.3 Rotating a leaked secret
1. GitHub App settings → **Generate a new client secret** → delete the old one.
2. Update it in Cloudflare (Production and Preview) → redeploy.
3. Rotate `COOKIE_ENCRYPTION_KEY` too (this logs everyone out, which is fine).
4. Note it in `docs/DECISIONS.md` (date, what happened, no secret values).

---

## 6. Cloudflare Pages setup

🧑 Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → choose the `whiteboard-app` repo.

| Setting | Value |
|---|---|
| Project name | `<project>` (gives `https://<project>.pages.dev`) |
| Production branch | `main` |
| Framework preset | None (or Vite) |
| Build command | `npm ci && npm run build` |
| Build output directory | `dist` |
| Root directory | `/` |
| Environment variable (build) | `NODE_VERSION` = same as `.nvmrc` |

🧑 **Settings → Environment variables**, add for **Production** (prod GitHub App) and **Preview** (dev GitHub App):
- `GITHUB_APP_CLIENT_ID`, `APP_ORIGIN`, `VITE_GITHUB_APP_SLUG`, `VITE_APP_NAME` — plain text
- `GITHUB_APP_CLIENT_SECRET`, `COOKIE_ENCRYPTION_KEY` — click **Encrypt**

Preview `APP_ORIGIN` = `https://staging.<project>.pages.dev`.

🧑 **Settings → Builds & deployments → Preview branches:** allow all branches (PR previews), and create a long-lived `staging` branch. Its stable alias `staging.<project>.pages.dev` is the only preview where GitHub login works (GitHub needs exact callback URLs; random preview URLs won't match). Other PR previews are fine for testing everything except login.

🧑 **Turn OFF** Cloudflare Web Analytics for this project (privacy promise: no analytics).

🤖 Functions live in `functions/` and are deployed automatically with the site:
```
functions/api/auth/login.ts      → GET  /api/auth/login
functions/api/auth/callback.ts   → GET  /api/auth/callback
functions/api/auth/refresh.ts    → POST /api/auth/refresh
functions/api/auth/logout.ts     → POST /api/auth/logout
functions/_middleware.ts         → shared: security headers on function responses, no logging
```

Optional custom domain (D2): **Custom domains → Set up** → add DNS → add the new callback URL to the prod GitHub App → update `APP_ORIGIN`.

---

## 7. Security headers (`public/_headers`)

🤖 Copied to `dist/` at build; Cloudflare applies them to every static response. Functions must set the same headers themselves (via `_middleware.ts`).

```
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.github.com; worker-src 'self' blob:; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Frame-Options: DENY

/api/*
  Cache-Control: no-store
```

Why each unusual part is there:
| Directive | Reason |
|---|---|
| `'wasm-unsafe-eval'` | Tesseract.js OCR runs WebAssembly. Nothing else needs it. |
| `style-src 'unsafe-inline'` | Excalidraw and React set inline styles. Scripts stay strict. Try removing it later and check if things still work. |
| `img-src data: blob:` | Pasted images and canvas exports. |
| `worker-src blob:` | OCR and other Web Workers. |
| `connect-src` | **Only** own origin + GitHub API. This enforces SEC-10. |

Self-hosting (required so no CDN is needed):
- **Excalidraw fonts:** copy the package's font files into `public/excalidraw-assets/` at build time and set `window.EXCALIDRAW_ASSET_PATH = "/excalidraw-assets/"` before Excalidraw loads (check the package docs for the exact folder for your version).
- **Tesseract:** copy worker script, core `.wasm`, and `eng.traineddata` into `public/ocr/`; set `workerPath`, `corePath`, `langPath` accordingly.

Check: after deploying, run the site URL through a header checker such as securityheaders.com (🧑) — target grade **A** or better. In CI, the E2E network audit enforces the CSP behaviour.

---

## 8. Auth functions — implementation contract

🤖 Implement exactly this behaviour (spec `01-PROJECT-SPEC.md` §10.2, SEC-05/06/12/15/16).

### 8.1 Cookies
| Cookie | Content | Attributes | Lifetime |
|---|---|---|---|
| `__Host-wb_oauth` | `state` (+ PKCE verifier), encrypted | `HttpOnly; Secure; SameSite=Lax; Path=/` | 10 minutes |
| `__Host-wb_rt` | refresh token, encrypted (AES-GCM with `COOKIE_ENCRYPTION_KEY`) | `HttpOnly; Secure; SameSite=Strict; Path=/` | up to refresh-token expiry |

- `SameSite=Lax` on the OAuth cookie is required: the callback arrives as a top-level navigation from github.com, and `Strict` cookies are not sent on that request.
- `__Host-` prefix requires `Secure`, `Path=/` and no `Domain`. Chrome and Firefox accept `Secure` cookies on `http://localhost`. If a browser refuses them in local dev, drop the prefix **only when** `APP_ORIGIN` starts with `http://localhost`.

### 8.2 Endpoints
**`GET /api/auth/login`**
1. Generate a random `state` (32 bytes). Generate a PKCE verifier/challenge **if GitHub supports PKCE for GitHub Apps** (check the docs; if not, use `state` only).
2. Set `__Host-wb_oauth`.
3. `302` → `https://github.com/login/oauth/authorize?client_id=…&redirect_uri=${APP_ORIGIN}/api/auth/callback&state=…[&code_challenge=…&code_challenge_method=S256]`

**`GET /api/auth/callback?code&state`**
1. Read and clear `__Host-wb_oauth`; reject if missing/expired or `state` differs (constant-time compare).
2. `POST https://github.com/login/oauth/access_token` with `client_id`, `client_secret`, `code`, `redirect_uri` (+ `code_verifier`), header `Accept: application/json`.
3. On success: set `__Host-wb_rt` with the **refresh token**. **Discard** the access token here (the app gets a fresh one via refresh).
4. `302` → `/?github=connected`. On failure: `302` → `/?github=error&reason=<short-code>` (never include tokens or GitHub's raw error body).

**`POST /api/auth/refresh`**
1. Require `Origin === APP_ORIGIN` and `Content-Type: application/json`; else `403`.
2. Read `__Host-wb_rt`; if missing → `401`.
3. `POST https://github.com/login/oauth/access_token` with `grant_type=refresh_token`, `refresh_token`, `client_id`, `client_secret`.
4. GitHub rotates the refresh token: set the **new** one in `__Host-wb_rt`.
5. Respond `200 {"accessToken": "...", "expiresAt": "ISO-8601"}` with `Cache-Control: no-store`.
6. If GitHub says the refresh token is invalid/expired → clear the cookie, `401`.

**`POST /api/auth/logout`**
1. Same `Origin` / content-type checks.
2. If a token is available, revoke it: `DELETE https://api.github.com/applications/{client_id}/token` with basic auth `client_id:client_secret` and body `{"access_token": "..."}`.
3. Clear `__Host-wb_rt`. `204`.
4. Frontend also wipes the in-memory token and shows a link to `https://github.com/settings/installations` so users can uninstall the app.

### 8.3 Rules for all functions
- No `console.log` of requests, bodies, headers, cookies, codes or tokens. Log only `endpoint + status + short error code`.
- Timeouts on outbound fetches (10 s).
- Return generic error messages to the client.
- Unit-test with mocked `fetch` (see `03-TEST-SCENARIOS.md`, AUTH-* cases).

---

## 9. Local development

🤖/🧑 First run:
```powershell
npm ci
```
```powershell
npx playwright install --with-deps
```
```powershell
Copy-Item .dev.vars.example .dev.vars
```
🧑 Fill `.dev.vars` with the **dev** GitHub App values.

Day-to-day (two options):

| Goal | Command | URL |
|---|---|---|
| UI work, no login | `npm run dev` (Vite) | `http://localhost:5173` |
| Full stack incl. auth functions + headers | `npm run dev:full` → `wrangler pages dev` proxying Vite | `http://localhost:8788` |

Suggested `package.json` scripts (🤖):
```json
{
  "scripts": {
    "dev": "vite",
    "dev:full": "wrangler pages dev --proxy 5173 -- npm run dev",
    "build": "tsc -b && vite build",
    "preview": "wrangler pages dev dist",
    "lint": "eslint . && prettier --check .",
    "typecheck": "tsc -b --noEmit",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "audit": "npm audit --audit-level=high",
    "verify": "npm run lint && npm run typecheck && npm run test && npm run build && npm run test:e2e"
  }
}
```
(Check `wrangler pages dev` flags against the current Wrangler docs; they have changed between versions.)

**Automated tests never call real GitHub.** E2E runs against `npm run preview` with the MSW GitHub mock enabled via a test-only build flag (`VITE_E2E_MOCK_GITHUB=true`) that is **impossible to enable in production builds** (build fails if set when `NODE_ENV=production` and `CF_PAGES_BRANCH=main`).

### 9.1 Live smoke test (🧑 human, before each production release)
Use a dedicated test GitHub account or a throwaway repo:
1. On `staging.<project>.pages.dev`: Connect GitHub → install on **one** new empty repo only.
2. Create workspace, 2 pages, paste an image, Sync. Check the commit on GitHub: only `.whiteboard/` and `workspaces/` changed.
3. Try to link a repo that contains code → app refuses.
4. Open the site in another browser → Open from GitHub → content matches.
5. Disconnect → token revoked (GitHub → Settings → Applications shows no active authorization after reload).
6. Record the result in `docs/TEST-REPORT.md`.

---

## 10. CI/CD

### 10.1 `.github/workflows/ci.yml` (🤖)
Pin every action to a **full commit SHA** (look them up at install time; tags shown here for readability only).
```yaml
name: ci
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4            # pin to SHA
      - uses: actions/setup-node@v4          # pin to SHA
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run audit
      - run: npx playwright install --with-deps
      - run: npm run verify
        env:
          VITE_E2E_MOCK_GITHUB: "true"
      - if: failure()
        uses: actions/upload-artifact@v4     # pin to SHA
        with:
          name: playwright-report
          path: playwright-report
          retention-days: 7
```
CI needs **no secrets**: GitHub is mocked.

### 10.2 `.github/dependabot.yml` (🤖)
```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule: { interval: weekly }
    open-pull-requests-limit: 5
  - package-ecosystem: github-actions
    directory: /
    schedule: { interval: weekly }
```

### 10.3 Deployment flow
| Event | Result |
|---|---|
| PR opened/updated | CI runs `verify`; Cloudflare builds a preview URL (login disabled there) |
| Merge to `staging` | Deploys `staging.<project>.pages.dev` with the **dev** GitHub App → run the live smoke test |
| Merge to `main` | CI green required (ruleset) → Cloudflare deploys production |
| Rollback | Cloudflare → Deployments → pick previous → **Rollback** (instant) |

---

## 11. Release checklist (🧑 with 🤖 help)
- [ ] `npm run verify` green on `main`; CI green
- [ ] All scenarios in `03-TEST-SCENARIOS.md` for completed phases pass; `docs/TEST-REPORT.md` updated
- [ ] Live smoke test (§9.1) passed on staging
- [ ] GitHub App permissions still exactly Contents RW + Metadata R; webhook off; no private key
- [ ] No secrets in repo: `git log -p | Select-String -Pattern "client_secret|ghu_|ghr_"` returns nothing meaningful; secret scanning has no open alerts
- [ ] Security headers grade A+/A; CSP `connect-src` unchanged
- [ ] `npm audit` has no high/critical
- [ ] Cloudflare Web Analytics off
- [ ] Privacy page text matches actual behaviour
- [ ] Tag the release (`v1.0.0`) and write release notes

---

## 12. Optional: no-server mode (F-GH-14)
For users who want zero third parties, or if the Pages Function is unavailable:
- The app also works on **GitHub Pages** (static) when built with `VITE_AUTH_MODE=pat`.
- 🧑 User creates a **fine-grained personal access token**: GitHub → Settings → Developer settings → Personal access tokens → Fine-grained → *Only select repositories* (their whiteboard repo) → Repository permissions: **Contents: Read and write** (Metadata read is automatic) → short expiry (e.g. 30 days).
- The app keeps the token **in memory only** by default; an explicit "Remember on this device" option may store it encrypted with a user passphrase. Always shows expiry and a "Forget token" button.
- Limitations: GitHub Pages can't set headers, so the CSP is a `<meta>` tag (`frame-ancestors` won't apply). Document this on the settings screen.

---

## 13. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "GitHub didn't connect: the sign-in took too long or was started in another tab" right after choosing repos on GitHub | Old app builds only: GitHub App still has "Request user authorization (OAuth) during installation" on | Turn it off and set the Setup URL with "Redirect on update" (table above). Current builds route this return correctly either way |
| `redirect_uri mismatch` from GitHub | Callback URL not registered exactly | Add the exact URL (scheme, host, port, path) to the GitHub App |
| Login works on staging but not on a PR preview | Preview URLs aren't registered callbacks | Expected; test login on `staging` only |
| Callback says "state mismatch" | OAuth cookie blocked or `SameSite=Strict` | Use `SameSite=Lax` for `__Host-wb_oauth`; check third-party cookie settings |
| Refresh returns 401 right after login | Refresh token cookie not set (`Secure` on http) | Use `localhost` (not `127.0.0.1`) or the dev-only prefix fallback (§8.1) |
| `409 Git Repository is empty` on sync | Repo has no commits | Initialise via Contents API (spec §10.4) |
| `422 Update is not a fast forward` | Repo changed during sync | Expected; app re-fetches and offers retry |
| Repo missing from picker | App not installed on that repo | "Manage repo access" → `github.com/apps/<slug>/installations/new` |
| Org repo missing | Org requires admin approval for apps | Ask an org owner to approve, or use a personal repo |
| Fonts load from a CDN / CSP errors in console | Excalidraw asset path not set | Set `EXCALIDRAW_ASSET_PATH` before import; self-host fonts |
| OCR fails with CSP error | WASM or worker blocked / loading from CDN | Self-host Tesseract files; keep `'wasm-unsafe-eval'` and `worker-src blob:` |
| Build fails on Cloudflare | Node version mismatch | Set `NODE_VERSION` to match `.nvmrc` |
