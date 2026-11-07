import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient, isValidEmail, MAX_EMAIL_LENGTH, toApiError } from '@transaction-report/shared';
import { Surface } from '../../atoms/surface/Surface';

interface ForgotPasswordPageProps {
  onBack: () => void;
  backLabel: string;
}

export function ForgotPasswordPage({ onBack, backLabel }: ForgotPasswordPageProps) {
  const [email, setEmail] = useState('');
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidEmail(email)) {
      setError('Please enter a valid email address');
      return;
    }

    setSubmitting(true);
    try {
      const { message } = await apiClient.forgotPassword(email.trim());
      setSentMessage(message);
    } catch (err) {
      setError(toApiError(err).error ?? 'Could not send a reset link');
    } finally {
      setSubmitting(false);
    }
  };

  if (sentMessage) {
    return (
      <main className="auth-page">
        <Surface className="auth-card">
          <h1 className="auth-card__title">Check your email</h1>
          <p className="auth-card__subtitle">{sentMessage} The link expires in 1 hour.</p>

          <button type="button" className="tab-primary-btn auth-card__submit" onClick={onBack}>
            {backLabel}
          </button>
        </Surface>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <Surface className="auth-card">
        <h1 className="auth-card__title">Forgot your password?</h1>
        <p className="auth-card__subtitle">Enter your email and we'll send you a reset link.</p>

        <form className="auth-card__form" onSubmit={handleSubmit} noValidate>
          <label className="auth-card__label">
            Email
            <input
              type="email"
              spellCheck={false}
              autoCapitalize="none"
              className="auth-card__input"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoComplete="email"
              maxLength={MAX_EMAIL_LENGTH}
              autoFocus
            />
          </label>

          {error && (
            <div className="tab-error-text" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="tab-primary-btn auth-card__submit"
            disabled={submitting || !email.trim()}
          >
            {submitting ? 'Sending…' : 'Send reset link'}
          </button>

          <button
            type="button"
            className="tab-ghost-btn auth-card__submit"
            onClick={onBack}
            disabled={submitting}
          >
            {backLabel}
          </button>
        </form>
      </Surface>
    </main>
  );
}
