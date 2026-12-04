import { expect, test } from 'vitest'
import { isAllowedUrl } from '../e2e/network'

const own = 'https://localhost:8788'

test.each([
  ['https://localhost:8788/assets/app.js', true],
  ['https://api.github.com/user/installations', true],
  ['data:image/png;base64,AAAA', true],
  ['blob:https://localhost:8788/1234', true],
  ['https://github.com/login', false],
  ['https://api.github.com.evil.example/x', false],
  ['http://api.github.com/x', false],
  ['https://unpkg.com/x.js', false],
  ['http://localhost:9999/', false],
  ['http://localhost:8788/', false],
])('isAllowedUrl(%s) === %s', (url, allowed) => {
  expect(isAllowedUrl(url, own)).toBe(allowed)
})
