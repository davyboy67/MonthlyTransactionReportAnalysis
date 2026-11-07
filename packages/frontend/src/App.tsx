import { useEffect, useState } from 'react';
import { apiClient } from '@transaction-report/shared';
import { Dashboard } from './components/pages/dashboard/dashboard';
import { LoginPage } from './components/pages/login/LoginPage';
import { RegisterPage } from './components/pages/register/RegisterPage';
import { ForgotPasswordPage } from './components/pages/forgotPassword/ForgotPasswordPage';
import { ResetPasswordPage } from './components/pages/resetPassword/ResetPasswordPage';

type AuthScreen = 'login' | 'register' | 'forgot';

const PASSWORD_UPDATED_NOTICE = 'Password updated. Sign in with your new password.';

function App() {
  const [authenticated, setAuthenticated] = useState(apiClient.isAuthenticated());
  const [screen, setScreen] = useState<AuthScreen>('login');
  const [notice, setNotice] = useState<string>();
  const [resetToken, setResetToken] = useState(
    () => new URLSearchParams(window.location.search).get('reset')
  );

  useEffect(() => {
    const handleLogout = () => {
      setAuthenticated(false);
      setScreen('login');
    };
    window.addEventListener('auth:logout', handleLogout);
    return () => window.removeEventListener('auth:logout', handleLogout);
  }, []);

  // Keeps the token out of the browser history and out of Referer headers.
  useEffect(() => {
    if (resetToken) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [resetToken]);

  const showScreen = (next: AuthScreen) => {
    setNotice(undefined);
    setScreen(next);
  };

  const leaveReset = (next: AuthScreen) => {
    setResetToken(null);
    showScreen(next);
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

  if (screen === 'forgot') {
    return <ForgotPasswordPage onBack={() => showScreen('login')} backLabel={backLabel} />;
  }

  if (!authenticated) {
    if (screen === 'register') {
      return (
        <RegisterPage
          onRegistered={() => {
            setScreen('login');
            setAuthenticated(true);
          }}
          onCancel={() => showScreen('login')}
        />
      );
    }
    return (
      <LoginPage
        notice={notice}
        onLoggedIn={() => {
          setNotice(undefined);
          setAuthenticated(true);
        }}
        onRegister={() => showScreen('register')}
        onForgotPassword={() => showScreen('forgot')}
      />
    );
  }

  return <Dashboard />;
}

export default App;
