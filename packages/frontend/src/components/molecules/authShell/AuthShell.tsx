import type { ReactNode } from 'react';
import { Surface } from '../../atoms/surface/Surface';
import './AuthShell.css';

interface AuthShellProps {
  children: ReactNode;
}

/** The signed-out frame: photo backdrop, wordmark and a centred card. */
export function AuthShell({ children }: AuthShellProps) {
  return (
    <main className="auth-page">
      <p className="auth-page__wordmark">BudgetWise</p>
      <Surface className="auth-card">{children}</Surface>
    </main>
  );
}
