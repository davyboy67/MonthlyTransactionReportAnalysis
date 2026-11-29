import { PASSWORD_RULES, passwordsMatch } from '@transaction-report/shared';
import { IconCheck, IconPoint } from '@tabler/icons-react';
import { Icon } from '../../atoms/icon/Icon';
import { FloatingField } from '../floatingField/FloatingField';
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
      <FloatingField
        label="Password"
        type="password"
        value={password}
        onChange={e => onPasswordChange(e.target.value)}
        autoComplete="new-password"
        autoFocus
      />

      <FloatingField
        label="Confirm password"
        type="password"
        value={confirm}
        onChange={e => onConfirmChange(e.target.value)}
        autoComplete="new-password"
      />

      <ul className="password-fields__checklist" aria-label="Password requirements">
        {checklist.map(({ label, met }) => (
          <li key={label} className={met ? 'password-fields__rule--met' : undefined}>
            <Icon icon={met ? IconCheck : IconPoint} size={14} /> {label}
            <span className="visually-hidden">{met ? ' (done)' : ' (not yet)'}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
