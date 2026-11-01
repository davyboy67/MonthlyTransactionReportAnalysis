import { useEffect, useState } from 'react';
import { apiClient } from '@transaction-report/shared';
import { Dashboard } from './components/pages/dashboard/dashboard';
import { LoginPage } from './components/pages/login/LoginPage';
import { RegisterPage } from './components/pages/register/RegisterPage';

function App() {
  const [authenticated, setAuthenticated] = useState(apiClient.isAuthenticated());
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    const handleLogout = () => setAuthenticated(false);
    window.addEventListener('auth:logout', handleLogout);
    return () => window.removeEventListener('auth:logout', handleLogout);
  }, []);

  if (!authenticated) {
    if (registering) {
      return (
        <RegisterPage
          onRegistered={() => {
            setRegistering(false);
            setAuthenticated(true);
          }}
          onCancel={() => setRegistering(false)}
        />
      );
    }
    return (
      <LoginPage onLoggedIn={() => setAuthenticated(true)} onRegister={() => setRegistering(true)} />
    );
  }

  return <Dashboard />;
}

export default App;
