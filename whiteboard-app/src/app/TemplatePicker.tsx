import { TEMPLATES } from '../features/canvas/templates'
import { Modal } from './ui/Modal'

// F-WS-07: start a new page from a template.
export function TemplatePicker({
  onPick,
  onClose,
}: {
  onPick: (id: string, name: string) => void
  onClose: () => void
}) {
  return (
    <Modal title="New page from template" onClose={onClose}>
      <div className="template-grid">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              onClose()
              onPick(t.id, t.name)
            }}
          >
            {t.name}
          </button>
        ))}
      </div>
    </Modal>
  )
}
