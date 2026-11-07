import { PASSWORD_RULES, passwordsMatch } from '@transaction-report/shared';
import './PasswordFields.css';

interface PasswordFieldsProps {
  password: string;
  confirm: string;
  onPasswordChange: (password: string) => void;
  onConfirmChange: (confirm: string) => void;
}

export function PasswordFields({
  password,
  confirm,
  onPasswordChange,
  onConfirmChange,
}: PasswordFieldsProps) {
  const checklist = [
    ...PASSWORD_RULES.filter(rule => !rule.hiddenUntilBroken || !rule.isMet(password)).map(
      rule => ({ label: rule.label, met: rule.isMet(password) })
    ),
    { label: 'Passwords match', met: passwordsMatch(password, confirm) },
  ];

  return (
    <>
      <label className="auth-card__label">
        Password
        <input
          type="password"
          className="auth-card__input"
          value={password}
          onChange={e => onPasswordChange(e.target.value)}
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
          onChange={e => onConfirmChange(e.target.value)}
          autoComplete="new-password"
        />
      </label>

      <ul className="password-fields__checklist" aria-label="Password requirements">
        {checklist.map(({ label, met }) => (
          <li key={label} className={met ? 'password-fields__rule--met' : undefined}>
            <span aria-hidden="true">{met ? '✓' : '•'}</span> {label}
            <span className="visually-hidden">{met ? ' (done)' : ' (not yet)'}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
