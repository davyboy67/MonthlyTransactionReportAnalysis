import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient, isNewPasswordReady, toApiError } from '@transaction-report/shared';
import type { ApiError } from '@transaction-report/shared';
import { Surface } from '../../atoms/surface/Surface';
import { PasswordFields } from '../../molecules/passwordFields/PasswordFields';

interface ResetPasswordPageProps {
  token: string;
  onReset: () => void;
  onRequestNewLink: () => void;
  onBack: () => void;
  backLabel: string;
}

type LinkState =
  | { status: 'checking' }
  | { status: 'unusable'; reason: string; canRetry: boolean }
  | { status: 'valid'; firstName: string };

function isLinkRejected({ status }: ApiError): boolean {
  return status === 404 || status === 410;
}

function rejectedLink(apiError: ApiError): LinkState {
  return {
    status: 'unusable',
    reason: apiError.error ?? 'This reset link cannot be used',
    canRetry: false,
  };
}

export function ResetPasswordPage({
  token,
  onReset,
  onRequestNewLink,
  onBack,
  backLabel,
}: ResetPasswordPageProps) {
  const [link, setLink] = useState<LinkState>({ status: 'checking' });
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .validatePasswordReset(token)
      .then(({ firstName }) => {
        if (!cancelled) setLink({ status: 'valid', firstName });
      })
      .catch(err => {
        if (cancelled) return;
        const apiError = toApiError(err);
        setLink(
          isLinkRejected(apiError)
            ? rejectedLink(apiError)
            : {
                status: 'unusable',
                reason: 'We could not check this link. Please try again.',
                canRetry: true,
              }
        );
      });
    return () => {
      cancelled = true;
    };
  }, [token, checkAttempt]);

  const checkAgain = () => {
    setLink({ status: 'checking' });
    setCheckAttempt(attempt => attempt + 1);
  };

  const canReset = isNewPasswordReady(password, confirm) && !submitting;

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!canReset) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.resetPassword(token, password);
      onReset();
    } catch (err) {
      const apiError = toApiError(err);
      if (isLinkRejected(apiError)) {
        setLink(rejectedLink(apiError));
      } else {
        setError(apiError.error ?? 'Could not reset your password');
      }
      setSubmitting(false);
    }
  };

  if (link.status === 'checking') {
    return (
      <main className="auth-page">
        <Surface className="auth-card">
          <h1 className="auth-card__title">Reset your password</h1>
          <p className="auth-card__subtitle">Checking your link…</p>
        </Surface>
      </main>
    );
  }

  if (link.status === 'unusable') {
    return (
      <main className="auth-page">
        <Surface className="auth-card">
          <h1 className="auth-card__title">Reset your password</h1>
          <p className="auth-card__subtitle" role="alert">
            {link.reason}
          </p>

          <button
            type="button"
            className="tab-primary-btn auth-card__submit"
            onClick={link.canRetry ? checkAgain : onRequestNewLink}
          >
            {link.canRetry ? 'Try again' : 'Request a new link'}
          </button>

          <button type="button" className="tab-ghost-btn auth-card__submit" onClick={onBack}>
            {backLabel}
          </button>
        </Surface>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <Surface className="auth-card">
        <h1 className="auth-card__title">Choose a new password</h1>
        <p className="auth-card__subtitle">Hi {link.firstName}</p>

        <form className="auth-card__form" onSubmit={handleReset}>
          <PasswordFields
            password={password}
            confirm={confirm}
            onPasswordChange={setPassword}
            onConfirmChange={setConfirm}
          />

          {error && (
            <div className="tab-error-text" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="tab-primary-btn auth-card__submit" disabled={!canReset}>
            {submitting ? 'Resetting…' : 'Reset password'}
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
