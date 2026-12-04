export function bytesToDataURL(bytes: Uint8Array, mimeType: string): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${mimeType};base64,${btoa(binary)}`
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Decode a base64 data URL without fetch() (the CSP's connect-src does not allow data:). */
export function dataURLToBlob(dataURL: string): Blob {
  const comma = dataURL.indexOf(',')
  const mime = /^data:([^;,]+)/.exec(dataURL)?.[1] ?? 'application/octet-stream'
  const bytes = Uint8Array.from(atob(dataURL.slice(comma + 1)), (c) =>
    c.charCodeAt(0),
  )
  return new Blob([bytes], { type: mime })
}
