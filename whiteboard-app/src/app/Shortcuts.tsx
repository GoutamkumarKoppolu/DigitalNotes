import { getCanvasApi } from '../features/canvas/api'
import { Modal } from './ui/Modal'

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

// Plain-language guide: what each feature does and where to find it (no learning curve).
const GUIDE: [string, string][] = [
  [
    'Draw',
    'Pick a shape, arrow, pen or text in the toolbar at the top of the board, then drag on the board. Press Esc to go back to selecting.',
  ],
  [
    'Ready-made shapes',
    'Shapes (top right of the board, next to Library) lists every shape by name, grouped: flowchart, networking, compute, databases, messaging, cloud (with AWS, Azure and Google Cloud names) and more. Click one or drag it onto the board. Library keeps your own shapes; Browse libraries there adds free system-design and flowchart sets.',
  ],
  [
    'Mermaid diagrams',
    'More → Mermaid cheat sheet has an example for each diagram type and the syntax for every shape and arrow. Try it opens the example with a live preview.',
  ],
  [
    'Templates',
    'In the sidebar, Template starts a new page with a ready layout. You see a preview of each one first.',
  ],
  [
    'Images',
    'Insert image in the top bar, or paste (Ctrl+V) or drag a picture onto the board. Location data is removed automatically.',
  ],
  [
    'Page notes',
    'The Notes button opens notes for the page, with headings, checklists and code. They are saved with the page.',
  ],
  [
    'Search',
    'The search button finds text on every page, including words inside images.',
  ],
  [
    'Export and Import',
    'Export saves a page as PNG, SVG or PDF, or the whole workspace as a .zip backup. Import opens those files again.',
  ],
  [
    'Save to GitHub (optional)',
    'Keeps a copy of a workspace in a GitHub repo you choose: a backup with history that you can open on another device.',
  ],
  [
    'Present',
    'More → Present shows your frames (press F to draw one) as full-screen slides.',
  ],
  [
    'Your data',
    'Everything is saved in this browser as you work. Nothing is sent anywhere unless you save to GitHub.',
  ],
]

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
    <Modal title="Help & keyboard shortcuts" onClose={onClose}>
      <h3 className="help-heading">How to…</h3>
      <dl className="guide">
        {GUIDE.map(([term, how]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{how}</dd>
          </div>
        ))}
      </dl>
      <h3 className="help-heading">Keyboard shortcuts</h3>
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
      </div>
    </Modal>
  )
}
