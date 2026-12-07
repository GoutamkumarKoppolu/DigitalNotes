import { useEffect, useRef, useState } from 'react'
import { getCanvasApi } from '../features/canvas/api'

// F-PR-01 / P2-08: frames are slides, in name order ("1 Context", "2 Components", …).

type Frame = { id: string; name: string | null }

export function Presentation({
  onExit,
  onEmpty,
}: {
  onExit: () => void
  onEmpty: () => void
}) {
  const api = getCanvasApi()
  const [frames] = useState<Frame[]>(() =>
    (api?.getSceneElements() ?? [])
      .filter((e) => e.type === 'frame')
      .map((e) => ({
        id: e.id,
        name: 'name' in e ? (e.name as string | null) : null,
      }))
      .sort((a, b) =>
        (a.name ?? '').localeCompare(b.name ?? '', undefined, {
          numeric: true,
        }),
      ),
  )
  const [index, setIndex] = useState(0)
  const view = useRef(
    api
      ? (({ scrollX, scrollY, zoom }) => ({ scrollX, scrollY, zoom }))(
          api.getAppState(),
        )
      : null,
  )

  useEffect(() => {
    if (!frames.length) onEmpty()
    else
      void document.documentElement.requestFullscreen?.().catch(() => undefined) // optional nicety
  }, [frames.length, onEmpty])

  // Fit the current slide.
  useEffect(() => {
    const frame = api
      ?.getSceneElements()
      .find((e) => e.id === frames[index]?.id)
    if (!api || !frame) return
    // No animation: an easing scroll still running at Esc would overwrite the restored view.
    const fit = () =>
      api.scrollToContent([frame], {
        fitToViewport: true,
        viewportZoomFactor: 0.95,
      })
    fit()
    // Entering presentation hides the sidebar and toolbar, so the canvas grows: fit again.
    // Full screen or a window resize changes the canvas size later: refit whenever Excalidraw's
    // own size changes (it may pick up the new size after the window's resize event).
    let again = setTimeout(fit, 250)
    const sizeOf = (s: { width: number; height: number }) =>
      `${s.width}x${s.height}`
    let size = sizeOf(api.getAppState())
    const unsubscribe = api.onChange((_, s) => {
      if (sizeOf(s) === size) return
      size = sizeOf(s)
      clearTimeout(again)
      again = setTimeout(fit, 50)
    })
    return () => {
      clearTimeout(again)
      unsubscribe()
    }
  }, [api, frames, index])

  useEffect(() => {
    let done = false
    const exit = () => {
      if (done) return
      done = true
      if (api && view.current) api.updateScene({ appState: view.current }) // back where you were
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => undefined)
      onExit()
    }
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', 'PageDown', ' '].includes(e.key))
        setIndex((i) => Math.min(i + 1, frames.length - 1))
      else if (['ArrowLeft', 'PageUp'].includes(e.key))
        setIndex((i) => Math.max(i - 1, 0))
      else if (e.key === 'Escape') exit()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    // In full screen the browser keeps Esc for itself and only leaves full screen: end there too.
    const onFullscreen = () => {
      if (!document.fullscreenElement) exit()
    }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [api, frames.length, onExit])

  if (!frames.length) return null
  return (
    <div className="presentation-bar" role="status" aria-label="Presentation">
      <span>
        Slide {index + 1} / {frames.length}
        {frames[index].name ? ` · ${frames[index].name}` : ''}
      </span>
      <span className="muted">← → to move · Esc to exit</span>
    </div>
  )
}
