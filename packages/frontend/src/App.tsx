import { useEffect, useState } from 'react';
import { apiClient } from '@transaction-report/shared';
import type { UserProfile } from '@transaction-report/shared';
import { Dashboard } from './components/pages/dashboard/dashboard';
import { LoginPage } from './components/pages/login/LoginPage';
import { RegisterPage } from './components/pages/register/RegisterPage';
import { ForgotPasswordPage } from './components/pages/forgotPassword/ForgotPasswordPage';
import { ResetPasswordPage } from './components/pages/resetPassword/ResetPasswordPage';
import { ConfirmEmailPage } from './components/pages/confirmEmail/ConfirmEmailPage';
import { EmailNotVerifiedPage } from './components/pages/emailNotVerified/EmailNotVerifiedPage';
import { Surface } from './components/atoms/surface/Surface';

type AuthScreen = 'login' | 'register' | 'forgot';

const PASSWORD_UPDATED_NOTICE = 'Password updated. Sign in with your new password.';
const EMAIL_CONFIRMED_NOTICE = 'Email confirmed. Sign in to continue.';

function App() {
  const [authenticated, setAuthenticated] = useState(apiClient.isAuthenticated());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileFailed, setProfileFailed] = useState(false);
  const [screen, setScreen] = useState<AuthScreen>('login');
  const [notice, setNotice] = useState<string>();
  const [resetToken, setResetToken] = useState(
    () => new URLSearchParams(window.location.search).get('reset')
  );
  const [verifyToken, setVerifyToken] = useState(
    () => new URLSearchParams(window.location.search).get('verify')
  );

  useEffect(() => {
    const handleLogout = () => {
      setAuthenticated(false);
      setProfile(null);
      setProfileFailed(false);
      setScreen('login');
    };
    window.addEventListener('auth:logout', handleLogout);
    return () => window.removeEventListener('auth:logout', handleLogout);
  }, []);

  // Keeps the token out of the browser history and out of Referer headers.
  useEffect(() => {
    if (resetToken || verifyToken) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [resetToken, verifyToken]);

  useEffect(() => {
    if (!authenticated || profile || profileFailed) return;
    let cancelled = false;
    apiClient
      .getProfile()
      .then(user => {
        if (!cancelled) setProfile(user);
      })
      .catch(() => {
        if (!cancelled) setProfileFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authenticated, profile, profileFailed]);

  const showScreen = (next: AuthScreen) => {
    setNotice(undefined);
    setScreen(next);
  };

  const leaveReset = (next: AuthScreen) => {
    setResetToken(null);
    showScreen(next);
  };

  const signedIn = (user: UserProfile) => {
    setNotice(undefined);
    setScreen('login');
    setProfile(user);
    setAuthenticated(true);
  };

  const refreshProfile = () => {
    apiClient
      .getProfile()
      .then(setProfile)
      .catch(() => {});
  };

  const backLabel = authenticated ? 'Back to your dashboard' : 'Back to sign in';

  if (resetToken) {
    return (
      <ResetPasswordPage
        token={resetToken}
        onReset={() => {
          apiClient.logout();
          setResetToken(null);
          setScreen('login');
          setNotice(PASSWORD_UPDATED_NOTICE);
        }}
        onRequestNewLink={() => leaveReset('forgot')}
        onBack={() => leaveReset('login')}
        backLabel={backLabel}
      />
    );
  }

  if (verifyToken) {
    return (
      <ConfirmEmailPage
        token={verifyToken}
        onConfirmed={() => {
          setVerifyToken(null);
          if (authenticated) {
            setProfile(null);
            setProfileFailed(false);
          } else {
            setScreen('login');
            setNotice(EMAIL_CONFIRMED_NOTICE);
          }
        }}
        onBack={() => {
          setVerifyToken(null);
          showScreen('login');
        }}
        backLabel={backLabel}
      />
    );
  }

  if (screen === 'forgot') {
    return <ForgotPasswordPage onBack={() => showScreen('login')} backLabel={backLabel} />;
  }

  if (!authenticated) {
    if (screen === 'register') {
      return <RegisterPage onRegistered={signedIn} onCancel={() => showScreen('login')} />;
    }
    return (
      <LoginPage
        notice={notice}
        onLoggedIn={signedIn}
        onRegister={() => showScreen('register')}
        onForgotPassword={() => showScreen('forgot')}
      />
    );
  }

  if (!profile && !profileFailed) {
    return (
      <main className="auth-page">
        <Surface className="auth-card">
          <p className="auth-card__subtitle">Loading your account…</p>
        </Surface>
      </main>
    );
  }

  // A failed /Me still shows the dashboard rather than blocking a verified user; the backend
  // refuses an unverified account's data requests regardless.
  if (profile && !profile.emailVerified) {
    return <EmailNotVerifiedPage profile={profile} onVerified={setProfile} />;
  }

  return <Dashboard profile={profile} onProfileChanged={refreshProfile} />;
}

export default App;
