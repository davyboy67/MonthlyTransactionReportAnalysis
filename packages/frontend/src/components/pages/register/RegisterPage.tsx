import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  apiClient,
  EMAIL_TAKEN_MESSAGE,
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  isNewPasswordReady,
  isValidEmail,
  toApiError,
} from '@transaction-report/shared';
import type { UserProfile } from '@transaction-report/shared';
import { AuthShell } from '../../molecules/authShell/AuthShell';
import { PasswordFields } from '../../molecules/passwordFields/PasswordFields';
import { Button } from '../../atoms/button/Button';
import { FloatingField } from '../../molecules/floatingField/FloatingField';

interface RegisterPageProps {
  onRegistered: (user: UserProfile) => void;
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
    if (!isValidEmail(email)) {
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

  const canCreate = isNewPasswordReady(password, confirm) && !submitting;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setSubmitting(true);
    setError(null);
    try {
      const { user } = await apiClient.register({ firstName, lastName, email, password });
      onRegistered(user);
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
      <AuthShell>
        <h1 className="auth-card__title">Choose a password</h1>
        <p className="auth-card__subtitle">{email.trim()}</p>

        {/* Distinct keys stop React reusing Back as the details step's submit button, which the
            browser would then submit at the end of the same click. */}
        <form key="password" className="auth-card__form" onSubmit={handleCreate}>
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

          <Button type="submit" className="auth-card__submit" disabled={!canCreate}>
            {submitting ? 'Creating account…' : 'Create account'}
          </Button>

          <Button
            type="button"
            variant="ghost"
            className="auth-card__submit"
            onClick={() => {
              setStep('details');
              setError(null);
            }}
            disabled={submitting}
          >
            Back
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h1 className="auth-card__title">Create an account</h1>
      <p className="auth-card__subtitle">Tell us who you are</p>

      <form key="details" className="auth-card__form" onSubmit={handleNext} noValidate>
        <FloatingField
          label="First name"
          type="text"
          value={firstName}
          onChange={e => setFirstName(e.target.value)}
          autoComplete="given-name"
          maxLength={MAX_NAME_LENGTH}
          autoFocus
        />

        <FloatingField
          label="Surname"
          type="text"
          value={lastName}
          onChange={e => setLastName(e.target.value)}
          autoComplete="family-name"
          maxLength={MAX_NAME_LENGTH}
        />

        <FloatingField
          label="Email"
          type="email"
          spellCheck={false}
          autoCapitalize="none"
          value={email}
          onChange={e => {
            setEmail(e.target.value);
            setEmailTaken(false);
          }}
          autoComplete="email"
          maxLength={MAX_EMAIL_LENGTH}
        />

        {emailTaken && (
          <div className="tab-error-text" role="alert">
            {EMAIL_TAKEN_MESSAGE}.{' '}
            <button type="button" className="auth-card__link" onClick={onCancel}>
              Sign in instead
            </button>
          </div>
        )}

        {error && (
          <div className="tab-error-text" role="alert">
            {error}
          </div>
        )}

        <Button type="submit" className="auth-card__submit" disabled={submitting}>
          {submitting ? 'Checking…' : 'Next'}
        </Button>

        <Button
          type="button"
          variant="ghost"
          className="auth-card__submit"
          onClick={onCancel}
          disabled={submitting}
        >
          Back to sign in
        </Button>
      </form>
    </AuthShell>
  );
}
