const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  )

export const sha256Hex = async (bytes: Uint8Array) =>
  hex(await crypto.subtle.digest('SHA-256', bytes as BufferSource))
