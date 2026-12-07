// SEC-18: warn before sync when a page's text looks like a credential.
// shortcut: a few well-known token shapes, not a full secret scanner; extend the list if users ask.
const PATTERNS = [
  /\bAKIA[0-9A-Z]{16}\b/, // AWS access key id
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{22,}\b/, // GitHub fine-grained PAT
  /\bsk-[A-Za-z0-9_-]{20,}\b/, // OpenAI / Anthropic-style API keys
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/, // Slack tokens
  /\bAIza[0-9A-Za-z_-]{35}\b/, // Google API key
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
]

export const looksLikeSecret = (text: string) =>
  PATTERNS.some((p) => p.test(text))

interface PageText {
  title: string
  notesMarkdown: string
  canvas: { elements: readonly unknown[] }
}

/** Titles of pages whose title, notes or canvas text contain something that looks like a secret. */
export function pagesWithSecrets(pages: readonly PageText[]): string[] {
  return pages
    .filter((p) => {
      const texts = p.canvas.elements.map((e) => {
        const el = e as { text?: unknown; isDeleted?: boolean }
        return !el.isDeleted && typeof el.text === 'string' ? el.text : ''
      })
      return looksLikeSecret([p.title, p.notesMarkdown, ...texts].join('\n'))
    })
    .map((p) => p.title)
}
