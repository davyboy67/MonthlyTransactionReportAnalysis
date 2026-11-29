import { useEffect, useState } from 'react';
import { apiClient, toApiError } from '@transaction-report/shared';
import type { ApiError } from '@transaction-report/shared';
import { AuthShell } from '../../molecules/authShell/AuthShell';
import { Button } from '../../atoms/button/Button';

interface ConfirmEmailPageProps {
  token: string;
  onConfirmed: () => void;
  onBack: () => void;
  backLabel: string;
}

type LinkState =
  | { status: 'checking' }
  | { status: 'unusable'; reason: string; canRetry: boolean }
  | { status: 'valid'; firstName: string; email: string };

function isLinkRejected({ status }: ApiError): boolean {
  return status === 404 || status === 409 || status === 410;
}

function rejectedLink(apiError: ApiError): LinkState {
  return {
    status: 'unusable',
    reason: apiError.error ?? 'This confirmation link cannot be used',
    canRetry: false,
  };
}

// Confirms only on the button click, so mail scanners and link previews that open the link
// cannot use it up.
export function ConfirmEmailPage({ token, onConfirmed, onBack, backLabel }: ConfirmEmailPageProps) {
  const [link, setLink] = useState<LinkState>({ status: 'checking' });
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .validateEmailVerification(token)
      .then(({ firstName, email }) => {
        if (!cancelled) setLink({ status: 'valid', firstName, email });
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

  const handleConfirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.confirmEmail(token);
      onConfirmed();
    } catch (err) {
      const apiError = toApiError(err);
      if (isLinkRejected(apiError)) {
        setLink(rejectedLink(apiError));
      } else {
        setError(apiError.error ?? 'Could not confirm your email');
      }
      setSubmitting(false);
    }
  };

  if (link.status === 'checking') {
    return (
      <AuthShell>
        <h1 className="auth-card__title">Confirm your email</h1>
        <p className="auth-card__subtitle">Checking your link…</p>
      </AuthShell>
    );
  }

  if (link.status === 'unusable') {
    return (
      <AuthShell>
        <h1 className="auth-card__title">Confirm your email</h1>
        <p className="auth-card__subtitle" role="alert">
          {link.reason}
        </p>
        {!link.canRetry && (
          <p className="auth-card__subtitle">
            Sign in to ask for a new link or to use a different address.
          </p>
        )}

        {link.canRetry && (
          <Button
            type="button"
            className="auth-card__submit"
            onClick={() => {
              setLink({ status: 'checking' });
              setCheckAttempt(attempt => attempt + 1);
            }}
          >
            Try again
          </Button>
        )}

        <Button type="button" variant="ghost" className="auth-card__submit" onClick={onBack}>
          {backLabel}
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h1 className="auth-card__title">Confirm your email</h1>
      <p className="auth-card__subtitle">
        Hi {link.firstName}, confirm <strong>{link.email}</strong> as the email for your
        BudgetWise account.
      </p>

      {error && (
        <div className="tab-error-text" role="alert">
          {error}
        </div>
      )}

      <Button
        type="button"
        className="auth-card__submit"
        onClick={handleConfirm}
        disabled={submitting}
      >
        {submitting ? 'Confirming…' : 'Confirm my email'}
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
    </AuthShell>
  );
}
