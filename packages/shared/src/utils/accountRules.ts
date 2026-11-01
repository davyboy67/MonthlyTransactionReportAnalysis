export const MAX_NAME_LENGTH = 256;
export const MAX_EMAIL_LENGTH = 256;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists';

const MIN_PASSWORD_LENGTH = 8;

// bcrypt silently ignores everything past the first 72 bytes.
const MAX_PASSWORD_BYTES = 72;

export interface PasswordRule {
  label: string;
  isMet: (password: string) => boolean;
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
    label: `At most ${MAX_PASSWORD_BYTES} bytes`,
    isMet: password => new TextEncoder().encode(password).length <= MAX_PASSWORD_BYTES,
  },
];

export function passwordProblems(password: string): string[] {
  return PASSWORD_RULES.filter(rule => !rule.isMet(password)).map(rule => rule.label);
}
