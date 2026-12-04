// E2E only: a copy of dist/ for the WebKit project, served over plain HTTP on localhost.
// WebKit applies `upgrade-insecure-requests` even to http://localhost, rewriting the app's own
// script URLs to https://, and Wrangler's local HTTPS server stalls under load. So this copy's
// CSP drops only that directive. The exact production headers are asserted on Chromium and
// Firefox (tests/e2e/headers.spec.ts).
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

rmSync('dist-webkit', { recursive: true, force: true })
cpSync('dist', 'dist-webkit', { recursive: true })
const headers = readFileSync('dist-webkit/_headers', 'utf8')
const patched = headers.replace('; upgrade-insecure-requests', '')
if (patched === headers)
  throw new Error(
    'webkit-dist: upgrade-insecure-requests not found in _headers',
  )
writeFileSync('dist-webkit/_headers', patched)
