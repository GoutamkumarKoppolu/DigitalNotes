// Placeholders for open decision D1 (spec §18) — the human picks the final name.
export const APP_NAME: string = import.meta.env.VITE_APP_NAME ?? 'Whiteboard'
export const APP_ID = 'whiteboard-app'
// Spec §12: the Privacy page links to the source code.
export const SOURCE_URL: string =
  import.meta.env.VITE_SOURCE_URL ??
  'https://github.com/GoutamkumarKoppolu/DigitalNotes'
