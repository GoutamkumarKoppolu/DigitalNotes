import { describe, expect, it } from 'vitest'
import { looksLikeSecret, pagesWithSecrets } from '../../src/security/secrets'

describe('SEC-18 secret warning', () => {
  it.each([
    'key AKIAABCDEFGHIJKLMNOP here',
    'ghp_' + 'a'.repeat(36),
    'github_pat_' + 'A1'.repeat(15),
    'sk-' + 'x'.repeat(30),
    'xoxb-1234567890-abc',
    'AIza' + 'B'.repeat(35),
    '-----BEGIN RSA PRIVATE KEY-----',
  ])('flags %s', (text) => expect(looksLikeSecret(text)).toBe(true))

  it.each(['plain notes about AKIA', 'ghp_short', 'sk-abc', 'risk-assessment'])(
    'ignores %s',
    (text) => expect(looksLikeSecret(text)).toBe(false),
  )

  it('lists pages with a secret in notes or live canvas text', () => {
    const page = (title: string, notes: string, elements: unknown[] = []) => ({
      title,
      notesMarkdown: notes,
      canvas: { elements },
    })
    expect(
      pagesWithSecrets([
        page('Clean', 'nothing here', [{ text: 'hello' }]),
        page('Notes', 'token ghp_' + 'z'.repeat(40)),
        page('Canvas', '', [{ text: 'AKIAABCDEFGHIJKLMNOP' }]),
        page('Deleted', '', [
          { text: 'AKIAABCDEFGHIJKLMNOP', isDeleted: true },
        ]),
      ]),
    ).toEqual(['Notes', 'Canvas'])
  })
})
