// Self-hosted Excalidraw fonts (copied by vite.config.ts); never its CDN (SEC-11).
;(
  window as unknown as { EXCALIDRAW_ASSET_PATH: string }
).EXCALIDRAW_ASSET_PATH = '/excalidraw-assets/'
