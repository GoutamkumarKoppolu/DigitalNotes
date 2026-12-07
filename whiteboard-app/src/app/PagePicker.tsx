import type { Page } from '../storage/db'
import { Modal } from './ui/Modal'

// Pick another page in this workspace (F-WS-05 links).
export function PagePicker({
  title,
  pages,
  onPick,
  onClose,
}: {
  title: string
  pages: Page[]
  onPick: (p: Page) => void
  onClose: () => void
}) {
  return (
    <Modal title={title} onClose={onClose}>
      {pages.length ? (
        <ul className="repo-list" aria-label="Pages">
          {pages.map((p) => (
            <li key={p.id}>
              <button
                className="page-open"
                onClick={() => {
                  onClose()
                  onPick(p)
                }}
              >
                {p.title}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Add another page first.</p>
      )}
      <div className="modal-actions">
        <button onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  )
}
