import { getCanvasApi } from '../features/canvas/api'
import { Modal } from './ui/Modal'

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

// F-PR-03 (spec §13.2).
const SHORTCUTS: [string, string][] = [
  [`${mod}+K`, 'All commands (insert any shape by name)'],
  [`${mod}+Shift+F`, 'Search all pages'],
  [`${mod}+Alt+N`, 'New page'],
  [`${mod}+Alt+↑ / ↓`, 'Previous / next page'],
  [`${mod}+\\`, 'Toggle notes panel'],
  [`${mod}+Shift+S`, 'Save to GitHub'],
  [`${mod}+V`, 'Paste an image or shapes'],
  [`${mod}+Z / ${mod}+Shift+Z`, 'Undo / redo'],
  ['?', 'This help'],
]

export function Shortcuts({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose}>
      <table className="shortcuts">
        <tbody>
          {SHORTCUTS.map(([keys, action]) => (
            <tr key={keys}>
              <td>
                <kbd>{keys}</kbd>
              </td>
              <td>{action}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="modal-actions">
        <button
          onClick={() => {
            onClose()
            getCanvasApi()?.updateScene({
              appState: { openDialog: { name: 'help' } },
            })
          }}
        >
          Drawing shortcuts…
        </button>
        <button className="primary" onClick={onClose} autoFocus>
          Close
        </button>
      </div>
    </Modal>
  )
}
