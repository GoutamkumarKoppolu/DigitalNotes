import { useState } from 'react'
import { getCanvasApi } from '../canvas/api'
import { applyRedaction, type ScreenRect } from './redact'

// F-MD-06: drag a box over the selected image, then apply. Shown over the canvas.
export function RedactOverlay({
  pageId,
  onDone,
  onError,
}: {
  pageId: string
  onDone: () => void
  onError: (msg: string) => void
}) {
  const [start, setStart] = useState<{ x: number; y: number } | null>(null)
  const [rect, setRect] = useState<ScreenRect | null>(null)
  const [busy, setBusy] = useState(false)

  const apply = async () => {
    const api = getCanvasApi()
    if (!api || !rect) return
    setBusy(true)
    try {
      await applyRedaction(api, pageId, rect)
      onDone()
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Redaction failed.')
      setBusy(false)
    }
  }

  return (
    <div
      className="redact-overlay"
      role="application"
      aria-label="Drag over the part of the image to hide"
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Escape' && onDone()}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('.redact-bar')) return
        setStart({ x: e.clientX, y: e.clientY })
        setRect(null)
      }}
      onPointerMove={(e) => {
        if (!start) return
        setRect({
          left: Math.min(start.x, e.clientX),
          top: Math.min(start.y, e.clientY),
          right: Math.max(start.x, e.clientX),
          bottom: Math.max(start.y, e.clientY),
        })
      }}
      onPointerUp={() => setStart(null)}
    >
      {rect && (
        <div
          className="redact-box"
          style={{
            position: 'fixed',
            left: rect.left,
            top: rect.top,
            width: rect.right - rect.left,
            height: rect.bottom - rect.top,
          }}
        />
      )}
      <div className="redact-bar" role="toolbar" aria-label="Redaction">
        <span>
          Redaction is permanent: the covered pixels are deleted from the stored
          image and can’t be undone.
        </span>
        <button onClick={onDone} disabled={busy}>
          Cancel
        </button>
        <button
          className="danger"
          onClick={() => void apply()}
          disabled={!rect || busy}
        >
          Apply redaction
        </button>
      </div>
    </div>
  )
}
