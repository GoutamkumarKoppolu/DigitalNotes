import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import { MarkdownView, toggleTask } from '../../src/features/notes/markdown'

test('toggleTask flips only the task at the given offset', () => {
  const md = '- [ ] one\n- [x] two\n'
  expect(toggleTask(md, 0)).toBe('- [x] one\n- [x] two\n')
  expect(toggleTask(md, md.indexOf('- [x]'))).toBe('- [ ] one\n- [ ] two\n')
  expect(toggleTask('no tasks', 0)).toBe('no tasks')
})

test('SEC-07: raw HTML, scripts, handlers and javascript: links are not rendered', () => {
  const { container } = render(
    <MarkdownView
      source={
        '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1)) [ok](https://example.com)'
      }
    />,
  )
  expect(container.querySelector('script, img, iframe')).toBeNull()
  const links = [...container.querySelectorAll('a')]
  expect(links.map((a) => a.getAttribute('href'))).not.toContain(
    'javascript:alert(1)',
  )
  for (const a of links)
    expect(a.getAttribute('rel')).toBe('noopener noreferrer')
})

test('SEC-08: a Markdown image pointing elsewhere is shown as text, never fetched', () => {
  const { container } = render(
    <MarkdownView source={'![tracker](https://example.com/pixel.png)'} />,
  )
  expect(container.querySelector('img')).toBeNull()
  expect(container.textContent).toContain('[image: tracker]')
})

test('fenced code is highlighted', () => {
  const { container } = render(
    <MarkdownView source={'```python\ndef f():\n    return 1\n```'} />,
  )
  expect(container.querySelector('code .hljs-keyword')?.textContent).toBe('def')
})
