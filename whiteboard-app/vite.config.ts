import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const FONTS_SRC = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts'
const FONTS_DEST = 'public/excalidraw-assets/fonts'

/** Self-host Excalidraw's fonts (config doc §7) so nothing loads from a CDN. */
const excalidrawFonts = (): Plugin => ({
  name: 'excalidraw-fonts',
  buildStart() {
    if (!existsSync(FONTS_DEST))
      cpSync(FONTS_SRC, FONTS_DEST, { recursive: true })
  },
})

/**
 * Excalidraw appends a CDN (esm.sh) as a last-resort source for every font. We self-host the
 * fonts and allow no third-party hosts (SEC-10/11), so remove that fallback from its code.
 */
const FALLBACK_PUSH =
  /[\w$]+\.push\(\s*new URL\(\s*[\w$]+\s*,\s*[\w$]+\.ASSETS_FALLBACK_URL\s*\)\s*\)/g
const noFontCdn = (): Plugin => ({
  name: 'excalidraw-no-font-cdn',
  enforce: 'pre',
  transform(code, id) {
    if (
      !id.includes('@excalidraw/excalidraw') ||
      !code.includes('ASSETS_FALLBACK_URL')
    )
      return
    const patched = code
      .replace(FALLBACK_PUSH, 'void 0')
      .replaceAll('https://esm.sh/', '/no-cdn/')
    if (patched === code)
      throw new Error(
        `excalidraw-no-font-cdn: pattern not found in ${id}; update the plugin`,
      )
    return { code: patched, map: null }
  },
})

/** Self-host OCR (F-MD-07): Tesseract worker, its WebAssembly cores and English data. */
const OCR_FILES: [string, string][] = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js'],
  ...['lstm', 'simd-lstm', 'relaxedsimd-lstm'].map((v): [string, string] => [
    `node_modules/tesseract.js-core/tesseract-core-${v}.wasm.js`,
    `public/ocr/core/tesseract-core-${v}.wasm.js`,
  ]),
  [
    'node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz',
    'public/ocr/lang/eng.traineddata.gz',
  ],
]
const ocrAssets = (): Plugin => ({
  name: 'ocr-assets',
  buildStart() {
    for (const [from, to] of OCR_FILES) if (!existsSync(to)) cpSync(from, to)
  },
})

/** Emit sw.js with this build's files precached (F-PR-04). Fonts are cached on first use. */
const serviceWorker = (): Plugin => ({
  name: 'service-worker',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = [
      '/',
      ...Object.keys(bundle)
        .filter((f) => !f.endsWith('.map') && f !== 'index.html')
        .map((f) => `/${f}`),
    ]
    const version = createHash('sha256')
      .update(files.join('\n'))
      .digest('hex')
      .slice(0, 12)
    const source = readFileSync('sw/sw.template.js', 'utf8')
      .replaceAll('__VERSION__', version)
      .replace(
        '__PRECACHE__',
        JSON.stringify([...files, '/manifest.webmanifest', '/favicon.svg']),
      )
    this.emitFile({ type: 'asset', fileName: 'sw.js', source })
  },
})

export default defineConfig(({ mode }) => {
  // The GitHub mock and test hooks must never reach a production build (config doc §9).
  const mockRequested =
    mode === 'e2e' || process.env.VITE_E2E_MOCK_GITHUB === 'true'
  // Stricter than config doc §9 (main only): preview deploys are public URLs too.
  if (mockRequested && process.env.CF_PAGES)
    throw new Error('E2E/mock builds are not allowed on Cloudflare Pages')

  return {
    plugins: [
      react(),
      noFontCdn(),
      excalidrawFonts(),
      ocrAssets(),
      serviceWorker(),
    ],
    build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
    test: {
      environment: 'jsdom',
      include: ['tests/unit/**/*.test.{ts,tsx}', 'functions/**/*.test.ts'],
      setupFiles: ['tests/unit/setup.ts'],
      server: { deps: { inline: ['@excalidraw/excalidraw'] } },
      // 03-TEST-SCENARIOS §1. Unit coverage is measured on logic modules; UI is covered by E2E.
      coverage: {
        provider: 'v8',
        include: [
          'src/format/**',
          'src/security/**',
          'src/lib/**',
          'src/storage/**',
          'src/features/io/zip.ts',
          'src/features/io/pdf.ts',
          'src/features/search/**',
          'src/features/canvas/layout.ts',
          'src/features/github/**',
          'server/**',
        ],
        // UI and Excalidraw glue are exercised by the E2E suite instead.
        exclude: ['**/*.tsx', 'src/features/github/local.ts'],
        thresholds: {
          lines: 80,
          branches: 75,
          'src/format/**': { lines: 95, branches: 90 },
          'src/security/**': { lines: 95, branches: 90 },
          'src/features/github/**': { lines: 95, branches: 90 },
          'src/security/pathGuard.ts': { lines: 100, branches: 100 },
        },
      },
    },
  }
})
