import { Dexie, type EntityTable } from 'dexie'
import type { CanvasData, ImageMime } from '../format/schema'

// Local data model (spec §8). IndexedDB is the primary store; GitHub is optional.

export interface Workspace {
  id: string
  name: string
  slug: string
  createdAt: string
  updatedAt: string
  pageOrder: string[]
}

export interface Page {
  id: string
  workspaceId: string
  title: string
  slug: string
  tags: string[]
  createdAt: string
  updatedAt: string
  canvas: CanvasData
  notesMarkdown: string
  ocr: Record<string, string>
  links: { elementId: string; targetPageId: string }[]
}

export interface Asset {
  hash: string // sha256 hex of `bytes`
  mimeType: ImageMime
  bytes: Uint8Array
  width: number
  height: number
  byteSize: number
}

export interface Setting {
  key: string
  value: unknown
}

/** A workspace linked to a GitHub repo + branch (spec §8). Optional: absent = local only. */
export interface Link {
  workspaceId: string
  repoOwner: string
  repoName: string
  branch: string
  installationId: number
  lastSyncedCommitSha: string | null
  lastSyncedBlobShas: Record<string, string> // repo path -> git blob sha
}

export const db = new Dexie('whiteboard') as Dexie & {
  workspaces: EntityTable<Workspace, 'id'>
  pages: EntityTable<Page, 'id'>
  assets: EntityTable<Asset, 'hash'>
  settings: EntityTable<Setting, 'key'>
  links: EntityTable<Link, 'workspaceId'>
}

db.version(1).stores({
  workspaces: 'id, slug',
  pages: 'id, workspaceId',
  assets: 'hash',
  settings: 'key',
})
db.version(2).stores({ links: 'workspaceId' })
