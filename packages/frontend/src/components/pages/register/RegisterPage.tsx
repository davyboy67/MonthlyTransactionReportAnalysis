import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  apiClient,
  EMAIL_PATTERN,
  EMAIL_TAKEN_MESSAGE,
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  PASSWORD_RULES,
  toApiError,
} from '@transaction-report/shared';
import { Surface } from '../../atoms/surface/Surface';
import './RegisterPage.css';

interface RegisterPageProps {
  onRegistered: () => void;
  onCancel: () => void;
}

type Step = 'details' | 'password';

export function RegisterPage({ onRegistered, onCancel }: RegisterPageProps) {
  const [step, setStep] = useState<Step>('details');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const showEmailTaken = () => {
    setStep('details');
    setEmailTaken(true);
    setError(null);
  };

  const handleNext = async (e: FormEvent) => {
    e.preventDefault();
    setEmailTaken(false);
    setError(null);
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setError('Please fill in every field');
      return;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Please enter a valid email address');
      return;
    }

    setSubmitting(true);
    try {
      const { available } = await apiClient.checkEmailAvailable(email.trim());
      if (available) {
        setStep('password');
      } else {
        showEmailTaken();
      }
    } catch (err) {
      setError(toApiError(err).error ?? 'Could not check that email address');
    } finally {
      setSubmitting(false);
    }
  };

  const checklist = [
    ...PASSWORD_RULES.map(rule => ({ label: rule.label, met: rule.isMet(password) })),
    { label: 'Passwords match', met: password !== '' && password === confirm },
  ];
  const canCreate = checklist.every(item => item.met) && !submitting;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.register({ firstName, lastName, email, password });
      onRegistered();
    } catch (err) {
      const apiError = toApiError(err);
      if (apiError.status === 409) {
        showEmailTaken();
      } else {
        setError(apiError.error ?? 'Could not create your account');
      }
      setSubmitting(false);
    }
  };

  if (step === 'password') {
    return (
      <main className="auth-page">
        <Surface className="auth-card">
          <h1 className="auth-card__title">Choose a password</h1>
          <p className="auth-card__subtitle">{email.trim()}</p>

          {/* Distinct keys stop React reusing Back as the details step's submit button, which the
              browser would then submit at the end of the same click. */}
          <form key="password" className="auth-card__form" onSubmit={handleCreate}>
            <label className="auth-card__label">
              Password
              <input
                type="password"
                className="auth-card__input"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="new-password"
                autoFocus
              />
            </label>

            <label className="auth-card__label">
              Confirm password
              <input
                type="password"
                className="auth-card__input"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                autoComplete="new-password"
              />
            </label>

            <ul className="register-card__checklist" aria-label="Password requirements">
              {checklist.map(({ label, met }) => (
                <li key={label} className={met ? 'register-card__rule--met' : undefined}>
                  <span aria-hidden="true">{met ? '✓' : '•'}</span> {label}
                  <span className="visually-hidden">{met ? ' (done)' : ' (not yet)'}</span>
                </li>
              ))}
            </ul>

            {error && (
              <div className="tab-error-text" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="tab-primary-btn auth-card__submit" disabled={!canCreate}>
              {submitting ? 'Creating account…' : 'Create account'}
            </button>

            <button
              type="button"
              className="tab-ghost-btn auth-card__submit"
              onClick={() => {
                setStep('details');
                setError(null);
              }}
              disabled={submitting}
            >
              Back
            </button>
          </form>
        </Surface>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <Surface className="auth-card">
        <h1 className="auth-card__title">Create an account</h1>
        <p className="auth-card__subtitle">Tell us who you are</p>

        <form key="details" className="auth-card__form" onSubmit={handleNext} noValidate>
          <label className="auth-card__label">
            First name
            <input
              type="text"
              className="auth-card__input"
              value={firstName}
              onChange={e => setFirstName(e.target.value)}
              autoComplete="given-name"
              maxLength={MAX_NAME_LENGTH}
              autoFocus
            />
          </label>

          <label className="auth-card__label">
            Surname
            <input
              type="text"
              className="auth-card__input"
              value={lastName}
              onChange={e => setLastName(e.target.value)}
              autoComplete="family-name"
              maxLength={MAX_NAME_LENGTH}
            />
          </label>

          <label className="auth-card__label">
            Email
            <input
              type="email"
              spellCheck={false}
              autoCapitalize="none"
              className="auth-card__input"
              value={email}
              onChange={e => {
                setEmail(e.target.value);
                setEmailTaken(false);
              }}
              autoComplete="email"
              maxLength={MAX_EMAIL_LENGTH}
            />
          </label>

          {emailTaken && (
            <div className="tab-error-text" role="alert">
              {EMAIL_TAKEN_MESSAGE}.{' '}
              <button type="button" className="register-card__link" onClick={onCancel}>
                Sign in instead
              </button>
            </div>
          )}

          {error && (
            <div className="tab-error-text" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="tab-primary-btn auth-card__submit" disabled={submitting}>
            {submitting ? 'Checking…' : 'Next'}
          </button>

          <button
            type="button"
            className="tab-ghost-btn auth-card__submit"
            onClick={onCancel}
            disabled={submitting}
          >
            Back to sign in
          </button>
        </form>
      </Surface>
    </main>
  );
}
