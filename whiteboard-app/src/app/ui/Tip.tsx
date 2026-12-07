import { cloneElement, useId, useRef, useState, type ReactElement } from 'react'

/**
 * A guidance tooltip: what a control does and its shortcut, on hover or keyboard focus.
 * The text is also the control's accessible description, so screen readers hear it too.
 */
export function Tip({
  title,
  text,
  shortcut,
  align = 'center',
  children,
}: {
  title: string
  text?: string
  shortcut?: string
  align?: 'start' | 'center' | 'end'
  children: ReactElement<{ 'aria-describedby'?: string }>
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = (delay: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpen(true), delay)
  }
  const hide = () => {
    clearTimeout(timer.current)
    setOpen(false)
  }
  return (
    <span
      className="tip-wrap"
      onMouseEnter={() => show(350)}
      onMouseLeave={hide}
      onFocus={(e) => e.target.matches(':focus-visible') && show(0)}
      onBlur={hide}
      onKeyDown={(e) => e.key === 'Escape' && hide()}
      onClick={hide}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      <span
        role="tooltip"
        id={id}
        className={`tip tip-${align}`}
        hidden={!open}
      >
        <strong>{title}</strong>
        {text && <span className="tip-text">{text}</span>}
        {shortcut && <kbd>{shortcut}</kbd>}
      </span>
    </span>
  )
}
