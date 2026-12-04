import { lazy, Suspense, useEffect } from 'react'
import { useApp } from './store'
import { LoadError } from './ui/LoadError'
import { Notice } from './ui/Notice'
import { Welcome } from './Welcome'

// The editor (and Excalidraw) loads only once there is a workspace to edit.
const Layout = lazy(() =>
  import('./Layout').then((m) => ({ default: m.Layout })),
)

export default function App() {
  const { ready, workspaces, theme, init } = useApp()

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  if (!ready) return null
  if (workspaces.length)
    return (
      <LoadError>
        <Suspense fallback={null}>
          <Layout />
        </Suspense>
      </LoadError>
    )
  return (
    <>
      <Welcome />
      <Notice />
    </>
  )
}
