// E2E builds only (`vite build --mode e2e`): lets tests seed and inspect local data quickly.
// Statically excluded from production builds by the MODE check in main.tsx.
import { addSkeletons, getCanvasApi } from './features/canvas/api'
import { workspaceZip } from './features/io/exporters'
import { db } from './storage/db'
import * as repo from './storage/repo'

const hooks = { db, repo, getCanvasApi, addSkeletons, workspaceZip }
export type TestHooks = typeof hooks
;(window as unknown as { __wb: TestHooks }).__wb = hooks
