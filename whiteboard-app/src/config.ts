// D1 (spec §18), decided 2026-12-07: InkVault. APP_ID is written into synced repos; never change it.
export const APP_NAME: string = import.meta.env.VITE_APP_NAME ?? 'InkVault'
export const APP_ID = 'inkvault'
// Spec §12: the Privacy page links to the source code.
export const SOURCE_URL: string =
  import.meta.env.VITE_SOURCE_URL ??
  'https://github.com/GoutamkumarKoppolu/DigitalNotes'
