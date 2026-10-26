import { useState } from 'react';
import { apiClient, MAX_FEEDBACK_LENGTH } from '@transaction-report/shared';
import { Modal } from '../../atoms/modal/Modal';
import { showToast } from '../../atoms/toast/toastStore';
import './FeedbackDialog.css';

interface FeedbackDialogProps {
  returnFocusTo?: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function FeedbackDialog({ onClose, returnFocusTo }: FeedbackDialogProps) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const handleSubmit = async () => {
    setSending(true);
    try {
      await apiClient.submitFeedback(message.trim());
      showToast('success', 'Thanks, your feedback was sent.');
      onClose();
    } catch {
      showToast('error', "Couldn't send your feedback. Please try again later.");
      setSending(false);
    }
  };

  return (
    <Modal
      title="Suggest an improvement or report a bug"
      onClose={onClose}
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

      <p className="modal-note">It is sent with your name and email address so we can reply.</p>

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
