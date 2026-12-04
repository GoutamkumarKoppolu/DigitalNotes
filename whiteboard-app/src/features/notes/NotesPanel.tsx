import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/store'
import { db } from '../../storage/db'
import { savePage } from '../../storage/repo'
import { MarkdownView, toggleTask } from './markdown'

const MIN = 240
const MAX = 720

export default function NotesPanel({
  pageId,
  readOnly,
}: {
  pageId: string
  readOnly: boolean
}) {
  const setSaveState = useApp((s) => s.setSaveState)
  const [markdown, setMarkdown] = useState<string | null>(null)
  const [mode, setMode] = useState<'write' | 'preview'>('write')
  const [width, setWidth] = useState(360)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pending = useRef<string | null>(null)

  useEffect(() => {
    void db.pages.get(pageId).then((p) => {
      setMarkdown(p?.notesMarkdown ?? '')
      setMode(p?.notesMarkdown ? 'preview' : 'write')
    })
  }, [pageId])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    if (pending.current === null) return
    const value = pending.current
    pending.current = null
    setSaveState('saving')
    await savePage(pageId, { notesMarkdown: value })
    setSaveState('saved')
  }, [pageId, setSaveState])
  useEffect(() => {
    // Firefox may refuse IndexedDB writes during unload; the debounced save has already run.
    const onHide = () => void flush().catch(() => undefined)
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      void flush()
    }
  }, [flush])

  const update = (value: string) => {
    setMarkdown(value)
    pending.current = value
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 400)
  }

  if (markdown === null)
    return <aside className="notes" style={{ width }} aria-label="Notes" />

  return (
    <aside className="notes" style={{ width }} aria-label="Notes">
      <div
        className="notes-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize notes panel"
        aria-valuenow={width}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setWidth((w) => Math.min(MAX, w + 20))
          if (e.key === 'ArrowRight') setWidth((w) => Math.max(MIN, w - 20))
        }}
        onPointerDown={(e) => {
          const startX = e.clientX
          const startW = width
          const move = (ev: PointerEvent) =>
            setWidth(Math.min(MAX, Math.max(MIN, startW + startX - ev.clientX)))
          const up = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }}
      />
      <div className="notes-tabs" role="tablist" aria-label="Notes view">
        <button
          role="tab"
          aria-selected={mode === 'write'}
          onClick={() => setMode('write')}
        >
          Write
        </button>
        <button
          role="tab"
          aria-selected={mode === 'preview'}
          onClick={() => setMode('preview')}
        >
          Preview
        </button>
      </div>
      {mode === 'write' ? (
        <textarea
          className="notes-editor"
          aria-label="Notes (Markdown)"
          placeholder="Write notes in Markdown…  # heading, - [ ] task, ```code```"
          value={markdown}
          readOnly={readOnly}
          onChange={(e) => update(e.target.value)}
          onBlur={() => void flush()}
        />
      ) : (
        <div className="notes-preview markdown-body">
          <MarkdownView
            source={markdown}
            onToggleTask={
              readOnly
                ? undefined
                : (offset) => update(toggleTask(markdown, offset))
            }
          />
        </div>
      )}
    </aside>
  )
}
