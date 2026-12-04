const MAX = 60

/**
 * Folder-safe slug (spec §9.3): lowercase a-z0-9-, max 60 chars, `-2`, `-3`… on collision.
 * Names with no latin letters or digits (Hindi, emoji, spaces) fall back to `<prefix>-<short id>`.
 */
export function slugify(
  name: string,
  taken: Iterable<string>,
  prefix: string,
  id: string,
): string {
  const base =
    trimDashes(
      name
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, MAX),
    ) ||
    `${prefix}-${id
      .replace(/[^a-z0-9]/gi, '')
      .slice(0, 8)
      .toLowerCase()}`
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let n = 2; ; n++) {
    const suffix = `-${n}`
    const candidate = trimDashes(base.slice(0, MAX - suffix.length)) + suffix
    if (!used.has(candidate)) return candidate
  }
}

const trimDashes = (s: string) => s.replace(/^-+|-+$/g, '')

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
