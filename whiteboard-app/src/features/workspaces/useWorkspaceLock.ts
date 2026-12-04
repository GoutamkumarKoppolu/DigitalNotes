import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * F-WS-08: one editing tab per workspace (Web Locks). Other tabs become read-only until the
 * user takes over, which steals the lock and makes the previous tab read-only instead.
 * `epoch` changes whenever ownership changes so views reload fresh data.
 */
export function useWorkspaceLock(workspaceId: string | undefined) {
  const [state, setState] = useState<{ readOnly: boolean; epoch: number }>({
    readOnly: false,
    epoch: 0,
  })
  const release = useRef<(() => void) | undefined>(undefined)

  const acquire = useCallback(
    (steal: boolean) => {
      release.current?.()
      release.current = undefined
      if (!workspaceId || !navigator.locks) return
      const options: LockOptions = steal
        ? { steal: true }
        : { ifAvailable: true }
      navigator.locks
        .request(`whiteboard-workspace-${workspaceId}`, options, (lock) => {
          setState((s) => ({ readOnly: !lock, epoch: s.epoch + 1 }))
          if (!lock) return
          return new Promise<void>((resolve) => (release.current = resolve))
        })
        .catch(() => setState((s) => ({ readOnly: true, epoch: s.epoch + 1 }))) // another tab took over
    },
    [workspaceId],
  )

  useEffect(() => {
    acquire(false)
    return () => release.current?.()
  }, [acquire])

  return { ...state, takeOver: () => acquire(true) }
}
