// SEC-10: the app may only talk to its own origin and api.github.com.
export function isAllowedUrl(url: string, ownOrigin: string): boolean {
  const u = new URL(url)
  if (u.protocol === 'data:' || u.protocol === 'blob:') return true
  return u.origin === ownOrigin || u.origin === 'https://api.github.com'
}
