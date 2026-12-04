import './excalidrawAssets'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

if (import.meta.env.MODE === 'e2e') await import('./testHooks')
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  // Offline support is best effort; a reload during registration just retries next load.
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined)

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
