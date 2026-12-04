import { describe, expect, test } from 'vitest'
import {
  assertWritablePath,
  PathGuardError,
} from '../../src/security/pathGuard'

// Spec §10.7 + 03-TEST-SCENARIOS §8.3: every malicious fixture path, valid paths, near-misses.
const WS = 'ws'
const h = 'a'.repeat(64)

describe('allowed', () => {
  test.each([
    `workspaces/ws/pages/p/page.json`,
    `workspaces/ws/pages/p/assets/${h}.webp`,
    `workspaces/ws/pages/p/preview.svg`,
    `workspaces/ws/workspace.json`,
    `workspaces/ws/README.md`,
    '.whiteboard/repo.json',
  ])('%s', (path) =>
    expect(() => assertWritablePath(path, WS, true)).not.toThrow(),
  )

  test('README.md only when the repo has none', () => {
    expect(() => assertWritablePath('README.md', WS, false)).not.toThrow()
    expect(() => assertWritablePath('README.md', WS, true)).toThrow(
      /never modified/,
    )
  })
})

describe('rejected', () => {
  test.each([
    ['', /empty path/],
    ['../../.github/workflows/evil.yml', /relative segment/],
    ['workspaces/ws/assets/../../x', /relative segment/],
    ['workspaces/ws/./x', /relative segment/],
    ['/etc/passwd', /absolute/],
    ['C:/Windows/x', /absolute/],
    ['..\\..\\x', /backslash/],
    ['.git/config', /\.git/],
    ['workspaces/ws/.git/hooks/pre-commit', /\.git/],
    ['workspaces/ws/.GITattributes', /\.git/],
    ['.github/workflows/ci.yml', /\.git/],
    ['workspaces/ws/pages/p\u0000.json', /control/],
    ['workspaces/ws/pages/p\u007f.json', /control/],
    ['workspaces/ws/' + 'x'.repeat(300), /too long/],
    ['workspaces//ws/x', /empty segment/],
    ['workspaces/ws/', /empty segment/],
    ['workspaces/other-ws/pages/p/page.json', /outside this workspace/],
    ['workspacesX/ws/page.json', /outside this workspace/],
    ['WORKSPACES/ws/page.json', /outside this workspace/],
    ['workspaces/ws', /outside this workspace/],
    ['package.json', /outside this workspace/],
    ['src/index.ts', /outside this workspace/],
    ['.whiteboard/other.json', /outside this workspace/],
  ])('%j', (path, why) => {
    expect(() => assertWritablePath(path, WS, true)).toThrow(PathGuardError)
    expect(() => assertWritablePath(path, WS, true)).toThrow(why)
  })

  test('invalid workspace slug', () => {
    expect(() => assertWritablePath('workspaces/../x/y', '..', true)).toThrow(
      /relative segment/,
    )
    expect(() => assertWritablePath('workspaces/Ws/y', 'Ws', true)).toThrow(
      /invalid workspace slug/,
    )
  })

  test('non-string input', () => {
    expect(() =>
      assertWritablePath(undefined as unknown as string, WS, true),
    ).toThrow(/empty path/)
  })
})
