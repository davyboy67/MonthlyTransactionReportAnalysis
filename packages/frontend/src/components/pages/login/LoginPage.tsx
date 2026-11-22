import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient, formatLongDate, toApiError } from '@transaction-report/shared';
import type { UserProfile } from '@transaction-report/shared';
import { Surface } from '../../atoms/surface/Surface';
import './LoginPage.css';

interface LoginPageProps {
  onLoggedIn: (user: UserProfile) => void;
  onRegister: () => void;
  onForgotPassword: () => void;
  notice?: string;
}

export function LoginPage({ onLoggedIn, onRegister, onForgotPassword, notice }: LoginPageProps) {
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
      const { user } = await apiClient.login(email, password);
      onLoggedIn(user);
    } catch (err) {
      const apiError = toApiError(err);
      if (apiError.code === 'ACCOUNT_DEACTIVATED' && apiError.retentionEndsAt) {
        setRetentionEndsAt(apiError.retentionEndsAt);
      } else {
        setError(apiError.error ?? 'Invalid email or password');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleReactivate = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const { user } = await apiClient.reactivateAccount(email, password);
      onLoggedIn(user);
    } catch (err) {
      const apiError = toApiError(err);
      setError(
        apiError.status === 429 && apiError.error
          ? apiError.error
          : 'Could not reactivate your account'
      );
      setSubmitting(false);
    }
  };

  if (retentionEndsAt) {
    return (
      <main className="auth-page">
        <Surface className="auth-card">
          <h1 className="auth-card__title">Account deactivated</h1>
          <p className="auth-card__subtitle">
            You asked us to delete this account. Everything on it is permanently erased after{' '}
            {formatLongDate(retentionEndsAt)}.
          </p>

          <p className="auth-card__subtitle">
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
            className="tab-primary-btn auth-card__submit"
            onClick={handleReactivate}
            disabled={submitting}
          >
            {submitting ? 'Reactivating…' : 'Reactivate my account'}
          </button>

          <button
            type="button"
            className="tab-ghost-btn auth-card__submit"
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
    <main className="auth-page">
      <Surface className="auth-card">
        <h1 className="auth-card__title">Transaction Report</h1>
        <p className="auth-card__subtitle">Sign in to view your dashboard</p>

        {notice && (
          <p className="login-card__notice" role="status">
            {notice}
          </p>
        )}

        <form className="auth-card__form" onSubmit={handleSubmit}>
          <label className="auth-card__label">
            Email
            <input
              type="text"
              inputMode="email"
              spellCheck={false}
              autoCapitalize="none"
              className="auth-card__input"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoComplete="username"
              autoFocus
            />
          </label>

          <label className="auth-card__label">
            Password
            <input
              type="password"
              className="auth-card__input"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>

          <button
            type="button"
            className="auth-card__link login-card__forgot"
            onClick={onForgotPassword}
            disabled={submitting}
          >
            Forgot password?
          </button>

          {error && (
            <div className="tab-error-text" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="tab-primary-btn auth-card__submit"
            disabled={submitting || !email || !password}
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>

          <button
            type="button"
            className="tab-ghost-btn auth-card__submit"
            onClick={onRegister}
            disabled={submitting}
          >
            Create an account
          </button>
        </form>
      </Surface>
    </main>
  );
}
