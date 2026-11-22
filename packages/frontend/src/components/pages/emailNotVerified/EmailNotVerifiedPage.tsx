import { useState } from 'react';
import { apiClient, toApiError, UNVERIFIED_ACCOUNT_DAYS } from '@transaction-report/shared';
import type { UserProfile } from '@transaction-report/shared';
import { Surface } from '../../atoms/surface/Surface';
import { ChangeEmailForm } from '../../molecules/changeEmailForm/ChangeEmailForm';

interface EmailNotVerifiedPageProps {
  profile: UserProfile;
  onVerified: (profile: UserProfile) => void;
}

export function EmailNotVerifiedPage({ profile, onVerified }: EmailNotVerifiedPageProps) {
  const [sentTo, setSentTo] = useState(profile.pendingEmail ?? profile.email);
  const [changing, setChanging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>, fallbackError: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setError(toApiError(err).error ?? fallbackError);
    } finally {
      setBusy(false);
    }
  };

  const handleCheck = () =>
    run(async () => {
      const latest = await apiClient.getProfile();
      if (latest.emailVerified) {
        onVerified(latest);
      } else {
        setNotice(`Not confirmed yet. Use the link we sent to ${sentTo}.`);
      }
    }, 'Could not check your account');

  const handleResend = () =>
    run(async () => {
      const result = await apiClient.resendVerification();
      setSentTo(result.sentTo);
      setNotice(`We sent a new link to ${result.sentTo}.`);
    }, 'Could not send a new link');

  if (changing) {
    return (
      <main className="auth-page">
        <Surface className="auth-card">
          <h1 className="auth-card__title">Change your email</h1>
          <p className="auth-card__subtitle">
            We'll send a confirmation link to the new address.
          </p>

          <ChangeEmailForm
            onSent={address => {
              setSentTo(address);
              setChanging(false);
              setNotice(`We sent a link to ${address}.`);
            }}
            onCancel={() => setChanging(false)}
            cancelLabel="Back"
          />
        </Surface>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <Surface className="auth-card">
        <h1 className="auth-card__title">Confirm your email</h1>
        <p className="auth-card__subtitle">
          We sent a link to <strong>{sentTo}</strong>. Click it to start using Transaction Report.
          Accounts that aren't confirmed within {UNVERIFIED_ACCOUNT_DAYS} days are deleted.
        </p>

        {notice && (
          <p className="auth-card__subtitle" role="status">
            {notice}
          </p>
        )}

        {error && (
          <div className="tab-error-text" role="alert">
            {error}
          </div>
        )}

        <button
          type="button"
          className="tab-primary-btn auth-card__submit"
          onClick={handleCheck}
          disabled={busy}
        >
          I've confirmed it
        </button>

        <button
          type="button"
          className="tab-ghost-btn auth-card__submit"
          onClick={handleResend}
          disabled={busy}
        >
          Send the link again
        </button>

        <button
          type="button"
          className="tab-ghost-btn auth-card__submit"
          onClick={() => {
            setChanging(true);
            setError(null);
            setNotice(null);
          }}
          disabled={busy}
        >
          Wrong address? Change it
        </button>

        <button
          type="button"
          className="auth-card__link"
          onClick={() => apiClient.logout()}
          disabled={busy}
        >
          Sign out
        </button>
      </Surface>
    </main>
  );
}
