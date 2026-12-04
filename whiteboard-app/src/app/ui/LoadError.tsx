import { Component, type ReactNode } from 'react'

/**
 * If a lazily loaded part of the app fails to download (flaky network, or a tab left open
 * across a deploy), say so with a next step instead of showing a blank page.
 * Local data is untouched: it lives in IndexedDB, not in the failed chunk.
 */
export class LoadError extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="welcome" role="alert">
        <h1>Couldn’t load the editor</h1>
        <p className="lead">
          Part of the app didn’t download. Your work is safe in this browser.
        </p>
        <button className="primary" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    )
  }
}
