import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient, formatLongDate, toApiError } from '@transaction-report/shared';
import type { UserProfile } from '@transaction-report/shared';
import { AuthShell } from '../../molecules/authShell/AuthShell';
import { FloatingField } from '../../molecules/floatingField/FloatingField';
import { Button } from '../../atoms/button/Button';
import './LoginPage.css';

const REMEMBERED_EMAIL_KEY = 'remembered-email';

interface LoginPageProps {
  onLoggedIn: (user: UserProfile) => void;
  onRegister: () => void;
  onForgotPassword: () => void;
  notice?: string;
}

export function LoginPage({ onLoggedIn, onRegister, onForgotPassword, notice }: LoginPageProps) {
  const [rememberedEmail] = useState(() => localStorage.getItem(REMEMBERED_EMAIL_KEY));
  const [email, setEmail] = useState(rememberedEmail ?? '');
  const [password, setPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(rememberedEmail !== null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retentionEndsAt, setRetentionEndsAt] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;

    if (rememberEmail) localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    else localStorage.removeItem(REMEMBERED_EMAIL_KEY);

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
      <AuthShell>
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

        <Button
          type="button"
          className="auth-card__submit"
          onClick={handleReactivate}
          disabled={submitting}
        >
          {submitting ? 'Reactivating…' : 'Reactivate my account'}
        </Button>

        <Button
          type="button"
          variant="ghost"
          className="auth-card__submit"
          onClick={() => {
            setRetentionEndsAt(null);
            setError(null);
            setPassword('');
          }}
          disabled={submitting}
        >
          Back to sign in
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h1 className="auth-card__title">Welcome to BudgetWise</h1>

      {notice && (
        <p className="login-card__notice" role="status">
          {notice}
        </p>
      )}

      <form className="login-card__form" onSubmit={handleSubmit}>
        <FloatingField
          label="Username"
          type="text"
          inputMode="email"
          spellCheck={false}
          autoCapitalize="none"
          value={email}
          onChange={e => setEmail(e.target.value)}
          autoComplete="username"
          autoFocus={!rememberedEmail}
        />

        <FloatingField
          label="Password"
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={e => setPassword(e.target.value)}
          autoComplete="current-password"
          autoFocus={!!rememberedEmail}
          trailing={
            <button
              type="button"
              className="login-card__show"
              onClick={() => setShowPassword(shown => !shown)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          }
        />

        <label className="login-card__remember">
          <input
            type="checkbox"
            checked={rememberEmail}
            onChange={e => setRememberEmail(e.target.checked)}
          />
          Remember my username
        </label>

        {error && (
          <div className="tab-error-text" role="alert">
            {error}
          </div>
        )}

        <div className="login-card__actions">
          <button
            type="button"
            className="auth-card__link login-card__trouble"
            onClick={onForgotPassword}
            disabled={submitting}
          >
            Trouble logging in?
          </button>

          <Button
            type="submit"
            className="login-card__submit"
            disabled={submitting || !email || !password}
          >
            {submitting ? 'Logging in…' : 'Log in'}
          </Button>
        </div>
      </form>

      <p className="login-card__footer">
        New to BudgetWise?{' '}
        <button
          type="button"
          className="auth-card__link login-card__register"
          onClick={onRegister}
          disabled={submitting}
        >
          Create an account
        </button>
      </p>
    </AuthShell>
  );
}
