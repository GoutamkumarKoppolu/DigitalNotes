import { expect, test } from 'vitest'
import { diffElements } from '../../src/features/github/diff'

const el = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  x: 0,
  y: 0,
  type: 'rectangle',
  strokeColor: '#000',
  version: 1,
  ...extra,
})

test('P3-10 core: added, removed, moved and edited, ignoring bookkeeping fields', () => {
  const before = [
    el('same'),
    el('moved'),
    el('edited'),
    el('removed'),
    el('gone-already', { isDeleted: true }),
    el('touched'),
  ]
  const after = [
    el('same', { version: 9, versionNonce: 5, updated: 123, seed: 7 }),
    el('moved', { x: 50, y: 20 }),
    el('edited', { strokeColor: '#e03131', x: 10 }),
    el('added'),
    el('touched', { index: 'a1', boundElements: [] }),
  ]
  expect(diffElements(before, after)).toEqual({
    added: ['added'],
    removed: ['removed'],
    moved: ['moved'],
    edited: ['edited'],
  })
})
