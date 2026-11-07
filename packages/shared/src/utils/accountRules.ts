export const MAX_NAME_LENGTH = 256;
export const MAX_EMAIL_LENGTH = 256;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: unknown): email is string {
  return (
    typeof email === 'string' &&
    email.trim().length <= MAX_EMAIL_LENGTH &&
    EMAIL_PATTERN.test(email.trim())
  );
}

export const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists';

const MIN_PASSWORD_LENGTH = 8;

// bcrypt silently ignores everything past the first 72 bytes.
const MAX_PASSWORD_BYTES = 72;
const utf8 = new TextEncoder();

export interface PasswordRule {
  label: string;
  isMet: (password: string) => boolean;
  hiddenUntilBroken?: boolean;
}

export const PASSWORD_RULES: PasswordRule[] = [
  {
    label: `At least ${MIN_PASSWORD_LENGTH} characters`,
    isMet: password => password.length >= MIN_PASSWORD_LENGTH,
  },
  { label: 'A lowercase letter', isMet: password => /[a-z]/.test(password) },
  { label: 'An uppercase letter', isMet: password => /[A-Z]/.test(password) },
  { label: 'A number', isMet: password => /\d/.test(password) },
  {
    label: 'A shorter password',
    isMet: password => utf8.encode(password).length <= MAX_PASSWORD_BYTES,
    hiddenUntilBroken: true,
  },
];

export function passwordProblems(password: string): string[] {
  return PASSWORD_RULES.filter(rule => !rule.isMet(password)).map(rule => rule.label);
}

export function passwordsMatch(password: string, confirm: string): boolean {
  return password !== '' && password === confirm;
}

export function isNewPasswordReady(password: string, confirm: string): boolean {
  return passwordProblems(password).length === 0 && passwordsMatch(password, confirm);
}
