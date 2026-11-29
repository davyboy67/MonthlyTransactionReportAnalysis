import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient, isValidEmail, MAX_EMAIL_LENGTH, toApiError } from '@transaction-report/shared';
import { Button } from '../../atoms/button/Button';
import './ChangeEmailForm.css';

interface ChangeEmailFormProps {
  onSent: (sentTo: string) => void;
  onCancel: () => void;
  cancelLabel: string;
}

export function ChangeEmailForm({ onSent, onCancel, cancelLabel }: ChangeEmailFormProps) {
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!isValidEmail(newEmail)) {
      setError('Please enter a valid email address');
      return;
    }
    setSending(true);
    try {
      const { sentTo } = await apiClient.changeEmail(newEmail.trim(), password);
      onSent(sentTo);
    } catch (err) {
      setError(toApiError(err).error ?? 'Could not change your email');
      setSending(false);
    }
  };

  return (
    <form className="change-email-form" onSubmit={handleSubmit} noValidate>
      <label className="change-email-form__label">
        New email
        <input
          type="email"
          spellCheck={false}
          autoCapitalize="none"
          className="change-email-form__input"
          value={newEmail}
          onChange={event => setNewEmail(event.target.value)}
          autoComplete="email"
          maxLength={MAX_EMAIL_LENGTH}
          autoFocus
        />
      </label>

      <label className="change-email-form__label">
        Current password
        <input
          type="password"
          className="change-email-form__input"
          value={password}
          onChange={event => setPassword(event.target.value)}
          autoComplete="current-password"
        />
      </label>

      {error && (
        <div className="tab-error-text" role="alert">
          {error}
        </div>
      )}

      <div className="change-email-form__actions">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={sending}>
          {cancelLabel}
        </Button>
        <Button
          type="submit"
          disabled={sending || !newEmail.trim() || !password}
        >
          {sending ? 'Sending…' : 'Send confirmation link'}
        </Button>
      </div>
    </form>
  );
}
