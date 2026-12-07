import { useEffect } from 'react'
import { useApp } from '../store'

export function Notice() {
  const { notice, clearNotice } = useApp()
  useEffect(() => {
    if (notice?.kind !== 'info') return
    const t = setTimeout(clearNotice, 6000)
    return () => clearTimeout(t)
  }, [notice, clearNotice])
  return (
    <div className="notice-region" role="status" aria-live="polite">
      {notice && (
        <div className={`notice ${notice.kind}`}>
          <span>{notice.text}</span>
          <button
            className="icon"
            aria-label="Dismiss message"
            onClick={clearNotice}
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
}
