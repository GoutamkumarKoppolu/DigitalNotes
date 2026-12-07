import { unzipSync } from 'fflate'
import { ImportError } from '../../format/serialize'

// SEC-08: zip imports are bounded (zip bombs) and entry names are checked (zip slip).
export const ZIP_LIMITS = {
  zipBytes: 600 * 1024 * 1024,
  entries: 20_000,
  entryBytes: 60 * 1024 * 1024,
  totalBytes: 600 * 1024 * 1024,
  ratio: 200, // uncompressed / compressed, for entries over 1 MB
}

const SAFE_NAME = /^workspaces\/[a-z0-9-]+\/[A-Za-z0-9._/-]+$/

export function isSafeEntryName(name: string): boolean {
  return (
    name.length <= 255 &&
    SAFE_NAME.test(name) &&
    !name
      .split('/')
      .some(
        (seg) =>
          seg === '' ||
          seg === '.' ||
          seg === '..' ||
          seg.toLowerCase() === '.git',
      )
  )
}

/** Unzip only well-formed workspace entries; anything else (e.g. __MACOSX/) is ignored. */
export function safeUnzip(
  zip: Uint8Array,
  limits = ZIP_LIMITS,
): Record<string, Uint8Array> {
  if (zip.length > limits.zipBytes)
    throw new ImportError('This zip file is too large.')
  let count = 0
  let total = 0
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(zip, {
      filter: (f) => {
        if (f.name.endsWith('/')) return false
        if (++count > limits.entries)
          throw new ImportError('This zip has too many files.')
        if (
          hasControlOrBackslash(f.name) ||
          f.name.startsWith('/') ||
          f.name.split('/').includes('..')
        )
          throw new ImportError('This zip contains unsafe file paths.')
        if (!isSafeEntryName(f.name)) return false
        total += f.originalSize
        if (f.originalSize > limits.entryBytes || total > limits.totalBytes)
          throw new ImportError('This zip expands to more data than allowed.')
        if (
          f.originalSize > 1024 * 1024 &&
          f.originalSize / Math.max(f.size, 1) > limits.ratio
        )
          throw new ImportError(
            'This zip looks like a compression bomb and was rejected.',
          )
        return true
      },
    })
  } catch (e) {
    if (e instanceof ImportError) throw e
    throw new ImportError('This file is not a valid zip.')
  }
  // Declared sizes can lie; check what was actually produced.
  const actual = Object.values(files).reduce((n, b) => n + b.length, 0)
  if (
    actual > limits.totalBytes ||
    Object.values(files).some((b) => b.length > limits.entryBytes)
  )
    throw new ImportError('This zip expands to more data than allowed.')
  return files
}

const hasControlOrBackslash = (name: string) =>
  name.includes('\\') || [...name].some((ch) => ch.charCodeAt(0) < 32)
