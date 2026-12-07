import { describe, expect, it } from 'vitest'
import { openLink, parseOpenLink } from '../../src/features/github/openLink'

describe('"Open in InkVault" links', () => {
  it('round-trips a repo and workspace', () => {
    const url = openLink(
      'https://inkvault.pages.dev',
      'priya',
      'notes',
      'placement-prep',
    )
    expect(url).toBe(
      'https://inkvault.pages.dev/?repo=priya%2Fnotes&workspace=placement-prep',
    )
    expect(parseOpenLink(new URL(url).search)).toEqual({
      owner: 'priya',
      name: 'notes',
      workspace: 'placement-prep',
    })
  })

  it('accepts a repo-only link', () => {
    expect(parseOpenLink('?repo=Some-Org/my.notes_2')).toEqual({
      owner: 'Some-Org',
      name: 'my.notes_2',
    })
  })

  it.each([
    '',
    '?workspace=x',
    '?repo=onlyowner',
    '?repo=a/b/c',
    '?repo=-bad/notes',
    '?repo=owner/..',
    '?repo=owner/.',
    '?repo=own%20er/notes',
    '?repo=owner/no%2Fslash',
    `?repo=${'a'.repeat(40)}/notes`,
    '?repo=owner/notes&workspace=../etc',
    '?repo=owner/notes&workspace=Upper',
    '?repo=owner/notes&workspace=-dash',
    `?repo=owner/notes&workspace=${'a'.repeat(61)}`,
    '?repo=owner/notes&workspace=<script>',
  ])('rejects %s', (search) => expect(parseOpenLink(search)).toBeNull())
})
