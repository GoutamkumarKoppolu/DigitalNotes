import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The GitHub mock must never reach a production build (config doc §9).
if (
  process.env.VITE_E2E_MOCK_GITHUB === 'true' &&
  process.env.NODE_ENV === 'production' &&
  process.env.CF_PAGES_BRANCH === 'main'
) {
  throw new Error('VITE_E2E_MOCK_GITHUB must not be set for production builds')
}

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}', 'functions/**/*.test.ts'],
  },
})
