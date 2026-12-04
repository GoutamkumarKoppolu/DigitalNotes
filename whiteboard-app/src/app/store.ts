import { create } from 'zustand'
import { db, type Page, type Workspace } from '../storage/db'
import * as repo from '../storage/repo'

type Theme = 'light' | 'dark'
export type SaveState = 'idle' | 'saving' | 'saved'

interface State {
  ready: boolean
  workspaces: Workspace[]
  pages: Page[] // pages of the current workspace, in sidebar order
  workspaceId?: string
  pageId?: string
  theme: Theme
  notesOpen: boolean
  saveState: SaveState
  notice?: { kind: 'info' | 'error'; text: string }
  /** Which GitHub dialog to reopen after returning from GitHub's login page. */
  pendingGitHub?: 'sync' | 'open'

  init(): Promise<void>
  refresh(): Promise<void>
  openWorkspace(id: string, pageId?: string): Promise<void>
  openPage(id: string): void
  createWorkspace(name: string): Promise<void>
  setTheme(theme: Theme): void
  toggleNotes(): void
  setSaveState(s: SaveState): void
  notify(text: string, kind?: 'info' | 'error'): void
  clearNotice(): void
  clearPendingGitHub(): void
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
  saveState: 'idle',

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
    // Back from GitHub's login page? Only then is any GitHub code loaded (spec §3 principle 8).
    if (new URLSearchParams(location.search).has('github')) {
      const { handleAuthRedirect } = await import('../features/github/auth')
      const result = await handleAuthRedirect()
      const pending = await setting<'sync' | 'open'>('githubPending')
      await db.settings.delete('githubPending')
      if (result === 'connected') set({ pendingGitHub: pending ?? 'sync' })
      else
        get().notify(
          "GitHub didn't connect. Nothing changed; you can try again.",
          'error',
        )
    }
    set({ ready: true })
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
    set({ workspaceId: id, pages, pageId: page?.id })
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

  toggleNotes() {
    const notesOpen = !get().notesOpen
    set({ notesOpen })
    void remember('notesOpen', notesOpen)
  },

  setSaveState: (saveState) => set({ saveState }),
  notify: (text, kind = 'info') => set({ notice: { text, kind } }),
  clearNotice: () => set({ notice: undefined }),
  clearPendingGitHub: () => set({ pendingGitHub: undefined }),
}))
