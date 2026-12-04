import { expect, test } from 'vitest'
import { jsonDepth, stableStringify } from '../../src/format/stableJson'

test('sorted keys at every level, 2-space indent, trailing newline', () => {
  const a = stableStringify({ b: 1, a: { d: [{ z: 1, y: 2 }], c: null } })
  const b = stableStringify({ a: { c: null, d: [{ y: 2, z: 1 }] }, b: 1 })
  expect(a).toBe(b)
  expect(a).toBe(
    '{\n  "a": {\n    "c": null,\n    "d": [\n      {\n        "y": 2,\n        "z": 1\n      }\n    ]\n  },\n  "b": 1\n}\n',
  )
})

test('jsonDepth ignores brackets inside strings', () => {
  expect(jsonDepth('{"a":[1,{"b":"[[[{{{"}]}')).toBe(3)
  expect(jsonDepth('"\\"[["')).toBe(0)
  expect(jsonDepth('['.repeat(10_000) + ']'.repeat(10_000))).toBe(10_000)
})
