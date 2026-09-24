import { useState } from 'react';
import { apiClient, DELETION_RETENTION_DAYS } from '@transaction-report/shared';
import { Modal } from '../../atoms/modal/Modal';
import './DeleteAccountDialog.css';

interface DeleteAccountDialogProps {
  returnFocusTo?: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}

const CONFIRM_WORD = 'DELETE';

export function DeleteAccountDialog({ onClose, returnFocusTo }: DeleteAccountDialogProps) {
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await apiClient.requestAccountDeletion();
      apiClient.logout();
    } catch (err) {
      const message = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(message ?? 'Could not delete your account');
      setDeleting(false);
    }
  };

  return (
    <Modal title="Delete your account" onClose={onClose} returnFocusTo={returnFocusTo}>
      <p className="modal-note">
        Your account is disabled straight away and you will be signed out. After{' '}
        {DELETION_RETENTION_DAYS} days the following is permanently deleted and cannot be
        recovered:
      </p>

      <ul className="delete-account__list">
        <li>Your name and email address</li>
        <li>Every monthly report and its transactions</li>
        <li>Your budgets</li>
        <li>Any report PDFs generated and emailed to you</li>
      </ul>

      <p className="modal-note">
        Signing in again before then cancels the deletion and restores your account.
      </p>

      <label className="delete-account__field">
        <span>Type {CONFIRM_WORD} to confirm</span>
        <input
          type="text"
          className="delete-account__input"
          value={confirmation}
          onChange={event => setConfirmation(event.target.value)}
          autoComplete="off"
          autoFocus
        />
      </label>

      {error && (
        <div className="tab-error-text" role="alert">
          {error}
        </div>
      )}

      <div className="modal-actions">
        <button className="tab-ghost-btn" onClick={onClose} disabled={deleting}>
          Cancel
        </button>
        <button
          className="tab-primary-btn delete-account__confirm"
          onClick={handleDelete}
          disabled={confirmation !== CONFIRM_WORD || deleting}
        >
          {deleting ? 'Deleting…' : 'Delete my account'}
        </button>
      </div>
    </Modal>
  );
}
