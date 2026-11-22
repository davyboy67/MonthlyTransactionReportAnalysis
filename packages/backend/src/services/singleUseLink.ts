import { randomBytes, createHash } from 'node:crypto';

export function newLinkToken(): string {
  return randomBytes(32).toString('base64url');
}

// 32 random bytes cannot be guessed, so an unsalted SHA-256 is enough to store.
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Never taken from the request: a forged Origin would have the token mailed as a link to the
// attacker's site.
export function appUrl(): URL {
  if (!process.env.APP_URL) {
    throw new Error('APP_URL is not configured');
  }
  return new URL(process.env.APP_URL);
}
