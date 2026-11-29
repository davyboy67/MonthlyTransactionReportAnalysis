import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient, isValidEmail, MAX_EMAIL_LENGTH, toApiError } from '@transaction-report/shared';
import { AuthShell } from '../../molecules/authShell/AuthShell';
import { Button } from '../../atoms/button/Button';
import { FloatingField } from '../../molecules/floatingField/FloatingField';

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
      <AuthShell>
        <h1 className="auth-card__title">Check your email</h1>
        <p className="auth-card__subtitle">{sentMessage} The link expires in 1 hour.</p>

        <Button type="button" className="auth-card__submit" onClick={onBack}>
          {backLabel}
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h1 className="auth-card__title">Forgot your password?</h1>
      <p className="auth-card__subtitle">Enter your email and we'll send you a reset link.</p>

      <form className="auth-card__form" onSubmit={handleSubmit} noValidate>
        <FloatingField
          label="Email"
          type="email"
          spellCheck={false}
          autoCapitalize="none"
          value={email}
          onChange={e => setEmail(e.target.value)}
          autoComplete="email"
          maxLength={MAX_EMAIL_LENGTH}
          autoFocus
        />

        {error && (
          <div className="tab-error-text" role="alert">
            {error}
          </div>
        )}

        <Button
          type="submit"
          className="auth-card__submit"
          disabled={submitting || !email.trim()}
        >
          {submitting ? 'Sending…' : 'Send reset link'}
        </Button>

        <Button
          type="button"
          variant="ghost"
          className="auth-card__submit"
          onClick={onBack}
          disabled={submitting}
        >
          {backLabel}
        </Button>
      </form>
    </AuthShell>
  );
}
