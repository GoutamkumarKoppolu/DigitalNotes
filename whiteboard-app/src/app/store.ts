import { create } from 'zustand'
import { parseOpenLink, type OpenTarget } from '../features/github/openLink'
import { db, type Page, type Workspace } from '../storage/db'
import * as repo from '../storage/repo'

type Theme = 'light' | 'dark'
export type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

interface State {
  ready: boolean
  workspaces: Workspace[]
  pages: Page[] // pages of the current workspace, in sidebar order
  workspaceId?: string
  pageId?: string
  theme: Theme
  notesOpen: boolean
  /** The workspaces-and-pages sidebar; a drawer over the board on narrow screens. */
  sidebarOpen: boolean
  saveState: SaveState
  /** NF-05: set by a failed save, cleared only by a successful one (retries pass through 'saving'). */
  saveFailed: boolean
  notice?: { kind: 'info' | 'error'; text: string }
  /** Which GitHub dialog to reopen after returning from GitHub's login or repo-access page. */
  pendingGitHub?: 'sync' | 'open'
  /** Mirrors auth.ts's "has connected" flag: the top bar shows Connect, or Save and Disconnect. */
  githubConnected: boolean
  /** From an "Open in InkVault" link in a synced repo's README: what to open. */
  openTarget?: OpenTarget
  /** Bumped to reload the open page from storage (e.g. after restoring a version). */
  reloadToken: number
  /** F-MD-07: images left to read in the OCR queue. */
  ocrProgress?: { done: number; total: number }
  /** F-WS-04: show only pages with this tag. */
  tagFilter?: string
  /** Work for the canvas to do once a page has loaded: apply a template, or focus an element. */
  pendingCanvas?: { pageId: string; templateId?: string; elementId?: string }

  init(): Promise<void>
  refresh(): Promise<void>
  openWorkspace(id: string, pageId?: string): Promise<void>
  openPage(id: string): void
  createWorkspace(name: string): Promise<void>
  setTheme(theme: Theme): void
  toggleNotes(): void
  setSidebarOpen(open: boolean): void
  setSaveState(s: SaveState): void
  notify(text: string, kind?: 'info' | 'error'): void
  clearNotice(): void
  clearPendingGitHub(): void
  clearOpenTarget(): void
  setTagFilter(tag?: string): void
  setPendingCanvas(p?: {
    pageId: string
    templateId?: string
    elementId?: string
  }): void
  takePendingCanvas(
    pageId: string,
  ): { templateId?: string; elementId?: string } | undefined
}

const setting = async <T>(key: string) =>
  (await db.settings.get(key))?.value as T | undefined
const remember = (key: string, value: unknown) =>
  db.settings.put({ key, value })

export const useApp = create<State>((set, get) => ({
  ready: false,
  workspaces: [],
  pages: [],
  theme: window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light',
  notesOpen: true,
  sidebarOpen: window.matchMedia?.('(min-width: 901px)').matches ?? true,
  saveState: 'idle',
  saveFailed: false,
  githubConnected: false,
  reloadToken: 0,

  async init() {
    const [theme, last, notesOpen] = await Promise.all([
      setting<Theme>('theme'),
      setting<{ workspaceId: string; pageId?: string }>('last'),
      setting<boolean>('notesOpen'),
    ])
    const workspaces = await repo.listWorkspaces()
    set({
      workspaces,
      theme: theme ?? get().theme,
      notesOpen: notesOpen ?? true,
    })
    const ws =
      workspaces.find((w) => w.id === last?.workspaceId) ?? workspaces[0]
    if (ws) await get().openWorkspace(ws.id, last?.pageId)
    // Arrived from an "Open in InkVault" README link: remember the target (it must survive the
    // GitHub login round trip) and take it out of the address bar.
    const target = parseOpenLink(location.search)
    if (target) {
      await remember('openTarget', target)
      history.replaceState(null, '', location.pathname)
      set({ openTarget: target, pendingGitHub: 'open' })
    }
    // Back from GitHub's login or repo-access page? Only then is any GitHub code loaded
    // (spec §3 principle 8).
    const params = new URLSearchParams(location.search)
    if (params.has('github') || params.has('installation_id')) {
      const auth = await import('../features/github/auth')
      const access = auth.handleAccessRedirect()
      const result = access ? 'connected' : await auth.handleAuthRedirect()
      const pending = await setting<'sync' | 'open'>('githubPending')
      await db.settings.delete('githubPending')
      if (result === 'connected') {
        const saved =
          pending === 'open'
            ? await setting<OpenTarget>('openTarget')
            : undefined
        // An install started on GitHub itself has nothing to reopen.
        if (pending || !access)
          set({ pendingGitHub: pending ?? 'sync', openTarget: saved })
      } else
        get().notify(
          result && typeof result === 'object'
            ? result.error
            : "GitHub didn't connect. Nothing changed; you can try again.",
          'error',
        )
    }
    // Read the flag itself: importing auth.ts here would load GitHub code for everyone.
    set({
      ready: true,
      githubConnected: (await setting<boolean>('githubConnected')) === true,
    })
  },

  async refresh() {
    const { workspaceId, pageId } = get()
    const workspaces = await repo.listWorkspaces()
    const pages = workspaceId ? await repo.listPages(workspaceId) : []
    const stillThere = pages.some((p) => p.id === pageId)
    set({
      workspaces,
      pages,
      workspaceId: workspaces.some((w) => w.id === workspaceId)
        ? workspaceId
        : workspaces[0]?.id,
      pageId: stillThere ? pageId : pages[0]?.id,
    })
    if (!workspaces.some((w) => w.id === workspaceId) && workspaces[0])
      await get().openWorkspace(workspaces[0].id)
  },

  async openWorkspace(id, pageId) {
    const pages = await repo.listPages(id)
    const page = pages.find((p) => p.id === pageId) ?? pages[0]
    set({ workspaceId: id, pages, pageId: page?.id, tagFilter: undefined })
    void remember('last', { workspaceId: id, pageId: page?.id })
  },

  openPage(id) {
    set({ pageId: id })
    void remember('last', { workspaceId: get().workspaceId, pageId: id })
  },

  async createWorkspace(name) {
    const { workspace, page } = await repo.createWorkspace(name)
    // Ask the browser not to evict local data once there is something worth keeping (spec §8).
    // Firefox may show a permission prompt; the request can be dropped on reload. Best effort.
    void navigator.storage?.persist?.().catch(() => undefined)
    set({ workspaces: await repo.listWorkspaces() })
    await get().openWorkspace(workspace.id, page.id)
  },

  setTheme(theme) {
    set({ theme })
    void remember('theme', theme)
  },

  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),

  toggleNotes() {
    const notesOpen = !get().notesOpen
    set({ notesOpen })
    void remember('notesOpen', notesOpen)
  },

  setSaveState: (saveState) =>
    set((s) => ({
      saveState,
      saveFailed:
        saveState === 'failed' || (s.saveFailed && saveState !== 'saved'),
    })),
  notify: (text, kind = 'info') => set({ notice: { text, kind } }),
  clearNotice: () => set({ notice: undefined }),
  clearPendingGitHub: () => set({ pendingGitHub: undefined }),
  clearOpenTarget: () => {
    set({ openTarget: undefined })
    void db.settings.delete('openTarget')
  },
  setTagFilter: (tagFilter) => set({ tagFilter }),
  setPendingCanvas: (pendingCanvas) => set({ pendingCanvas }),
  takePendingCanvas(pageId) {
    const p = get().pendingCanvas
    if (p?.pageId !== pageId) return undefined
    set({ pendingCanvas: undefined })
    return p
  },
}))
