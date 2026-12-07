import { useEffect, useState } from 'react'
import { TEMPLATES } from '../features/canvas/templates'
import { Modal } from './ui/Modal'

// One line on what each template gives you, shown with a preview of the real layout.
const ABOUT: Record<string, string> = {
  blank: 'An empty page.',
  flowchart: 'Steps, a decision and arrows between them.',
  'system-design':
    'Client, load balancer, services, cache, queue and database.',
  sequence: 'Messages between client, API and database, in order.',
  'mind-map': 'One idea in the middle, branches around it.',
  kanban: 'To do, doing and done columns.',
  retro: 'What went well, what to improve, action items.',
  cornell: 'Cues, notes and a summary, for study.',
  'study-plan': 'A week of topics, Monday to Sunday, with goals.',
}

// F-WS-07: start a new page from a template.
export function TemplatePicker({
  onPick,
  onClose,
}: {
  onPick: (id: string, name: string) => void
  onClose: () => void
}) {
  const [previews, setPreviews] = useState<Record<string, string>>({})

  useEffect(() => {
    let cancelled = false
    const urls: string[] = []
    void (async () => {
      const { convertToExcalidrawElements, exportToSvg } =
        await import('@excalidraw/excalidraw')
      for (const t of TEMPLATES) {
        const skeletons = t.build()
        if (!skeletons.length || cancelled) continue
        try {
          const svg = await exportToSvg({
            elements: convertToExcalidrawElements(skeletons as never),
            appState: { exportBackground: false },
            files: null,
            skipInliningFonts: true, // CSP: fonts are not inlined (DECISIONS)
          })
          // Shown through <img>, so nothing in the SVG can run.
          const url = URL.createObjectURL(
            new Blob([svg.outerHTML], { type: 'image/svg+xml' }),
          )
          urls.push(url)
          if (!cancelled) setPreviews((p) => ({ ...p, [t.id]: url }))
        } catch {
          // A missing preview is fine; the name and description still say what it is.
        }
      }
    })()
    return () => {
      cancelled = true
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  return (
    <Modal title="New page from template" onClose={onClose}>
      <p className="muted">
        Pick a layout to start from. You can change everything afterwards.
      </p>
      <div className="template-grid">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            className="template-card"
            aria-label={t.name}
            aria-describedby={`about-${t.id}`}
            onClick={() => {
              onClose()
              onPick(t.id, t.name)
            }}
          >
            <span className="template-preview">
              {previews[t.id] ? (
                <img src={previews[t.id]} alt="" />
              ) : (
                <span className="template-blank" aria-hidden="true" />
              )}
            </span>
            <span className="template-name">{t.name}</span>
            <span className="template-about" id={`about-${t.id}`}>
              {ABOUT[t.id] ?? ''}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  )
}
