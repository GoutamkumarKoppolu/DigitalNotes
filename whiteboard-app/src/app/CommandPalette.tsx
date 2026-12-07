import { useMemo, useState } from 'react'
import { fuzzyScore } from '../features/search/search'
import { Modal } from './ui/Modal'

// F-PR-02 (Ctrl/Cmd+K): find any command — including every built-in shape — by fuzzy text.

export interface Command {
  id: string
  label: string
  run: () => void | Promise<void>
}

export function CommandPalette({
  commands,
  onClose,
}: {
  commands: Command[]
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const matches = useMemo(
    () =>
      commands
        .map((c) => ({ c, score: fuzzyScore(c.label, query) }))
        .filter((m): m is { c: Command; score: number } => m.score !== null)
        .sort((a, b) => b.score - a.score)
        .slice(0, 30)
        .map((m) => m.c),
    [commands, query],
  )
  const run = (c: Command | undefined) => {
    if (!c) return
    onClose()
    void c.run()
  }
  return (
    <Modal title="Commands" onClose={onClose}>
      <input
        className="palette-input"
        aria-label="Type a command"
        placeholder="Type a command or a shape name…"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={
          matches[active] ? `cmd-${matches[active].id}` : undefined
        }
        autoFocus
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown')
            setActive((i) => Math.min(i + 1, matches.length - 1))
          else if (e.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0))
          else if (e.key === 'Enter') run(matches[active])
          else return
          e.preventDefault()
        }}
      />
      <ul
        id="palette-list"
        className="palette-list"
        role="listbox"
        aria-label="Commands"
      >
        {matches.map((c, i) => (
          <li
            key={c.id}
            id={`cmd-${c.id}`}
            role="option"
            aria-selected={i === active}
            onClick={() => run(c)}
            onMouseEnter={() => setActive(i)}
          >
            {c.label}
          </li>
        ))}
        {!matches.length && <li className="muted">No matching command.</li>}
      </ul>
    </Modal>
  )
}
