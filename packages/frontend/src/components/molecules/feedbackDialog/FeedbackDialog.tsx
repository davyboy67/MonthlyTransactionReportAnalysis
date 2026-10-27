import { useCallback, useRef, useState } from 'react';
import { apiClient, MAX_FEEDBACK_LENGTH } from '@transaction-report/shared';
import { Modal } from '../../atoms/modal/Modal';
import { showToast } from '../../atoms/toast/toastStore';
import './FeedbackDialog.css';

const SEND_FAILED = "Couldn't send your feedback. Please try again later.";

interface FeedbackDialogProps {
  returnFocusTo?: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function FeedbackDialog({ onClose, returnFocusTo }: FeedbackDialogProps) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref, not the state: Modal re-runs its focus effect whenever its onClose changes.
  const sendingRef = useRef(false);

  const closeUnlessSending = useCallback(() => {
    if (!sendingRef.current) onClose();
  }, [onClose]);

  const handleSubmit = async () => {
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      await apiClient.submitFeedback(message.trim());
      showToast('success', 'Thanks, your feedback was sent.');
      onClose();
    } catch (err) {
      const serverMessage = (err as { response?: { data?: { error?: string } } })?.response?.data
        ?.error;
      setError(serverMessage ?? SEND_FAILED);
      showToast('error', SEND_FAILED);
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <Modal
      title="Suggest an improvement or report a bug"
      onClose={closeUnlessSending}
      returnFocusTo={returnFocusTo}
    >
      <label className="feedback-dialog__field">
        <span>What would you like to tell us?</span>
        <textarea
          className="feedback-dialog__input"
          rows={6}
          maxLength={MAX_FEEDBACK_LENGTH}
          value={message}
          onChange={event => setMessage(event.target.value)}
          autoFocus
        />
      </label>

      {error ? (
        <p className="tab-error-text">{error}</p>
      ) : (
        <p className="modal-note">It is sent with your name and email address so we can reply.</p>
      )}

      <div className="modal-actions">
        <button className="tab-ghost-btn" onClick={onClose} disabled={sending}>
          Cancel
        </button>
        <button
          className="tab-primary-btn"
          onClick={handleSubmit}
          disabled={!message.trim() || sending}
        >
          {sending ? 'Sending…' : 'Submit'}
        </button>
      </div>
    </Modal>
  );
}
