import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient, formatLongDate } from '@transaction-report/shared';
import { Surface } from '../../atoms/surface/Surface';
import './LoginPage.css';

interface LoginPageProps {
  onLoggedIn: () => void;
}

export function LoginPage({ onLoggedIn }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retentionEndsAt, setRetentionEndsAt] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.login(email, password);
      onLoggedIn();
    } catch (err) {
      const data = (err as {
        response?: { data?: { code?: string; retentionEndsAt?: string; error?: string } };
      })?.response?.data;
      if (data?.code === 'ACCOUNT_DEACTIVATED' && data.retentionEndsAt) {
        setRetentionEndsAt(data.retentionEndsAt);
      } else {
        setError(data?.error ?? 'Invalid email or password');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleReactivate = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.reactivateAccount(email, password);
      onLoggedIn();
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: { error?: string } } })
        ?.response;
      setError(
        response?.status === 429 && response.data?.error
          ? response.data.error
          : 'Could not reactivate your account'
      );
      setSubmitting(false);
    }
  };

  if (retentionEndsAt) {
    return (
      <main className="login-page">
        <Surface className="login-card">
          <h1 className="login-card__title">Account deactivated</h1>
          <p className="login-card__subtitle">
            You asked us to delete this account. Everything on it is permanently erased after{' '}
            {formatLongDate(retentionEndsAt)}.
          </p>

          <p className="login-card__subtitle">
            Reactivating now cancels the deletion and restores your reports, transactions and
            budgets.
          </p>

          {error && (
            <div className="tab-error-text" role="alert">
              {error}
            </div>
          )}

          <button
            type="button"
            className="tab-primary-btn login-card__submit"
            onClick={handleReactivate}
            disabled={submitting}
          >
            {submitting ? 'Reactivating…' : 'Reactivate my account'}
          </button>

          <button
            type="button"
            className="tab-ghost-btn login-card__submit"
            onClick={() => {
              setRetentionEndsAt(null);
              setError(null);
              setPassword('');
            }}
            disabled={submitting}
          >
            Back to sign in
          </button>
        </Surface>
      </main>
    );
  }

  return (
    <main className="login-page">
      <Surface className="login-card">
        <h1 className="login-card__title">Transaction Report</h1>
        <p className="login-card__subtitle">Sign in to view your dashboard</p>

        <form className="login-card__form" onSubmit={handleSubmit}>
          <label className="login-card__label">
            Email
            <input
              type="text"
              inputMode="email"
              spellCheck={false}
              autoCapitalize="none"
              className="login-card__input"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoComplete="username"
              autoFocus
            />
          </label>

          <label className="login-card__label">
            Password
            <input
              type="password"
              className="login-card__input"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>

          {error && (
            <div className="tab-error-text" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="tab-primary-btn login-card__submit"
            disabled={submitting || !email || !password}
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </Surface>
    </main>
  );
}
