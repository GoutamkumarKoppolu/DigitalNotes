import { useState } from 'react'
import { Modal } from './ui/Modal'
import {
  ARROWS,
  DIRECTIONS,
  EDITABLE,
  PICTURE,
  SHAPES,
  type Example,
} from './mermaidExamples'

function Table({
  caption,
  rows,
}: {
  caption: string
  rows: [string, string][]
}) {
  return (
    <table className="cheat-table">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Write</th>
          <th scope="col">You get</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([code, result]) => (
          <tr key={code}>
            <td>
              <code>{code}</code>
            </td>
            <td>{result}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Card({ ex, onTry }: { ex: Example; onTry: (code: string) => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <li className="cheat-card">
      <span className="template-name">{ex.title}</span>
      <span className="template-about">{ex.about}</span>
      <pre>
        <code>{ex.code}</code>
      </pre>
      <div className="row">
        <button
          className="primary"
          aria-label={`Try the ${ex.title} example`}
          onClick={() => onTry(ex.code)}
        >
          Try it
        </button>
        <button
          aria-label={`Copy the ${ex.title} example`}
          onClick={() =>
            void navigator.clipboard
              .writeText(ex.code)
              .then(() => setCopied(true))
              .catch(() => undefined)
          }
        >
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
      </div>
    </li>
  )
}

export function MermaidGuide({
  onClose,
  onTry,
}: {
  onClose: () => void
  onTry: (code: string) => void
}) {
  return (
    <Modal title="Mermaid cheat sheet" onClose={onClose}>
      <div className="cheat">
        <p className="muted">
          Mermaid turns a few lines of text into a diagram. Pick an example and
          click <strong>Try it</strong>: it opens with a live preview, so you
          can change the text and see the result before you insert it.
        </p>
        <p className="muted">
          Groups (<code>subgraph … end</code>) are drawn too, but they turn the
          whole diagram into a picture. Leave them out to keep shapes editable.
        </p>

        <h3 className="help-heading">2 types become shapes you can edit</h3>
        <ul className="cheat-grid" aria-label="Editable diagram examples">
          {EDITABLE.map((ex) => (
            <Card key={ex.title} ex={ex} onTry={onTry} />
          ))}
        </ul>

        <h3 className="help-heading">Flowchart building blocks</h3>
        <div className="cheat-tables">
          <Table caption="Shapes" rows={SHAPES} />
          <Table caption="Connections" rows={ARROWS} />
          <Table caption="Direction (first line)" rows={DIRECTIONS} />
        </div>
        <p className="muted">
          Give a shape an id and a label once (<code>DB[Database]</code>), then
          use just the id (<code>API --&gt; DB</code>). Put labels with brackets
          or symbols in quotes: <code>A[&quot;Sign up (free)&quot;]</code>.
        </p>

        <h3 className="help-heading">Other types come in as a picture</h3>
        <p className="muted">
          These are drawn exactly as Mermaid draws them, as one picture you can
          move and resize but not edit shape by shape. Mermaid also has user
          journeys, Git graphs, quadrant charts and more.
        </p>
        <ul className="cheat-grid" aria-label="Picture diagram examples">
          {PICTURE.map((ex) => (
            <Card key={ex.title} ex={ex} onTry={onTry} />
          ))}
        </ul>
      </div>
    </Modal>
  )
}
