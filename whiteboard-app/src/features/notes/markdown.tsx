import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import css from 'highlight.js/lib/languages/css'
import go from 'highlight.js/lib/languages/go'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import Markdown, { type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'

// SEC-07: no raw HTML (react-markdown ignores it without rehype-raw), then rehype-sanitize
// with the GitHub-style default schema, then highlighting of a small, bundled language set.
const languages = {
  bash,
  c,
  cpp,
  css,
  go,
  java,
  javascript,
  json,
  python,
  rust,
  sql,
  typescript,
  xml,
  yaml,
}
const rehypePlugins = [
  rehypeSanitize,
  [rehypeHighlight, { languages, detect: false }],
] as const

/** Flip the `[ ]` / `[x]` of the task list item that starts at `offset` in the source. */
export function toggleTask(markdown: string, offset: number): string {
  const match = /\[( |x|X)\]/.exec(markdown.slice(offset))
  if (!match) return markdown
  const at = offset + match.index
  return (
    markdown.slice(0, at) +
    (match[1] === ' ' ? '[x]' : '[ ]') +
    markdown.slice(at + 3)
  )
}

export function MarkdownView({
  source,
  onToggleTask,
}: {
  source: string
  onToggleTask?: (offset: number) => void
}) {
  const components: Components = {
    a: ({ href, children }) => (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ),
    li: ({ node, className, children }) => {
      const offset = node?.position?.start.offset
      const isTask = className?.includes('task-list-item')
      return (
        <li
          className={className}
          onClick={(e) => {
            if (
              isTask &&
              offset !== undefined &&
              (e.target as HTMLElement).tagName === 'INPUT'
            )
              onToggleTask?.(offset)
          }}
        >
          {children}
        </li>
      )
    },
    // SEC-08: remote images are never loaded; ![alt](url) shows its alt text and the link.
    img: ({ src, alt }) =>
      typeof src === 'string' && /^(data|blob):/.test(src) ? (
        <img src={src} alt={alt ?? ''} />
      ) : (
        <span className="muted">
          [image: {alt || 'untitled'}]{src ? ` (${String(src)})` : ''}
        </span>
      ),
    input: ({ checked, type }) =>
      type === 'checkbox' ? (
        <input
          type="checkbox"
          checked={!!checked}
          readOnly={!onToggleTask}
          onChange={() => undefined}
          aria-label="Toggle task"
        />
      ) : null,
  }
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={rehypePlugins as never}
      components={components}
    >
      {source}
    </Markdown>
  )
}
