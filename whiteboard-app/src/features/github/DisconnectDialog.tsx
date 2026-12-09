import { useState } from 'react'
import { Modal } from '../../app/ui/Modal'
import { disconnect } from './auth'

// F-GH-10 / SEC-15 from the top bar: confirm, revoke, then point to GitHub's uninstall page.

const INSTALLATIONS_URL = 'https://github.com/settings/installations'

/** What disconnecting did. Also shown by the Save to GitHub dialog. */
export function DisconnectedMessage({ revoked }: { revoked: boolean }) {
  return (
    <>
      {revoked ? (
        <p role="status">
          Disconnected. The app’s access token was revoked and removed from this
          browser.
        </p>
      ) : (
        <p role="alert">
          This browser is disconnected, but GitHub could not be reached to
          revoke the app’s access. Revoke it on GitHub to be sure.
        </p>
      )}
      <p>
        To remove the app from your repos completely,{' '}
        <a href={INSTALLATIONS_URL} target="_blank" rel="noopener noreferrer">
          uninstall it on GitHub
        </a>
        .
      </p>
    </>
  )
}

export default function DisconnectDialog({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<'ask' | 'busy' | { revoked: boolean }>(
    'ask',
  )
  return (
    <Modal title="Disconnect GitHub" onClose={onClose}>
      {typeof state === 'object' ? (
        <DisconnectedMessage revoked={state.revoked} />
      ) : (
        <>
          <p>
            This browser stops using GitHub. Your boards stay here and in your
            repos, and each workspace remembers its repo, so after you connect
            again, Save to GitHub carries on where it left off.
          </p>
          <div className="modal-actions">
            <button onClick={onClose}>Cancel</button>
            <button
              className="primary"
              disabled={state === 'busy'}
              onClick={async () => {
                setState('busy')
                setState({ revoked: await disconnect() })
              }}
            >
              Disconnect
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
