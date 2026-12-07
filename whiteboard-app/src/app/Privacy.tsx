import { SOURCE_URL } from '../config'
import { Modal } from './ui/Modal'

// Spec §12, word for word in substance. Keep in step with what the code does (release checklist).
export function Privacy({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Privacy" onClose={onClose}>
      <ul className="privacy-list">
        <li>
          We have <strong>no database</strong> and{' '}
          <strong>no user accounts</strong>. Your boards are stored in your
          browser and, if you choose, in your own GitHub repo.
        </li>
        <li>
          Our only server code exchanges a GitHub login code for a token. It{' '}
          <strong>stores nothing and logs nothing</strong>.
        </li>
        <li>
          We can only access the GitHub repos <strong>you select</strong>, and
          we only write inside our own folders there.
        </li>
        <li>
          We <strong>never</strong> read your other repositories, your email, or
          your organizations.
        </li>
        <li>No analytics. No tracking. No cookies except the login cookie.</li>
        <li>
          The code is open source:{' '}
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
            {SOURCE_URL.replace(/^https:\/\//, '')}
          </a>
          .
        </li>
      </ul>
      <div className="modal-actions">
        <button className="primary" onClick={onClose} autoFocus>
          Close
        </button>
      </div>
    </Modal>
  )
}
