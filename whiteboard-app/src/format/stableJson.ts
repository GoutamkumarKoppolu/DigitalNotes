/** Deterministic JSON (spec §9.3): sorted keys, 2-space indent, trailing newline. */
export const stableStringify = (value: unknown) =>
  JSON.stringify(sortKeys(value), null, 2) + '\n'

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]),
    )
  return value
}

/**
 * Max bracket nesting of a JSON text, ignoring strings. Checked before JSON.parse so a
 * hostile 10,000-level file is rejected cheaply instead of blowing the stack later (SEC-08).
 */
export function jsonDepth(text: string): number {
  let depth = 0
  let max = 0
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (c === '\\') i++
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === '{' || c === '[') max = Math.max(max, ++depth)
    else if (c === '}' || c === ']') depth--
  }
  return max
}
