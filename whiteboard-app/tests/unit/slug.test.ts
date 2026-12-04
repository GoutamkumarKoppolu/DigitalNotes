import { expect, test } from 'vitest'
import { SLUG_RE, slugify } from '../../src/lib/slug'

const id = '3f2a9c1e-0000-4000-8000-000000000000'

test.each([
  ['Load Balancers', 'load-balancers'],
  ['  System   Design!! Prep  ', 'system-design-prep'],
  ['Café Résumé', 'cafe-resume'],
  ['हिंदी नोट्स', 'page-3f2a9c1e'], // EC-01: no latin letters → fallback
  ['🚀🚀', 'page-3f2a9c1e'],
  ['     ', 'page-3f2a9c1e'],
])('slugify(%j) = %s', (name, expected) => {
  expect(slugify(name, [], 'page', id)).toBe(expected)
})

test('200-char names are cut to 60 chars without a trailing dash', () => {
  const slug = slugify('a'.repeat(59) + ' ' + 'b'.repeat(140), [], 'page', id)
  expect(slug).toBe('a'.repeat(59))
  expect(slug.length).toBeLessThanOrEqual(60)
  expect(SLUG_RE.test(slug)).toBe(true)
})

test('duplicates get -2, -3 and stay within 60 chars', () => {
  expect(slugify('Arrays', ['arrays'], 'page', id)).toBe('arrays-2')
  expect(slugify('Arrays', ['arrays', 'arrays-2'], 'page', id)).toBe('arrays-3')
  const long = 'x'.repeat(60)
  const second = slugify(long, [long], 'page', id)
  expect(second).toBe('x'.repeat(58) + '-2')
})
