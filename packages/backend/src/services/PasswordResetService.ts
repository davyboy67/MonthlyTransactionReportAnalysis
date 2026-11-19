import { randomBytes, createHash } from 'node:crypto';
import type {
  IPasswordResetRepository,
  PasswordResetRecord,
} from '../repositories/passwordResetRepository';
import { canUseEmail, hashPassword, normaliseEmail } from './AuthService';
import { describeError } from './describeError';
import { sendPasswordResetEmail } from './EmailService';
import { describeSendError } from './sendError';

export const RESET_TTL_MINUTES = 60;
export const RESET_COOLDOWN_MINUTES = 5;

const LINK_USED_MESSAGE = 'This reset link has already been used';
const LINK_EXPIRED_MESSAGE = 'This reset link has expired';

export class ResetLinkNotFoundError extends Error {
  constructor() {
    super('This reset link is not valid');
    this.name = 'ResetLinkNotFoundError';
  }
}

export class ResetLinkUnusableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResetLinkUnusableError';
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function assertUsable(reset: PasswordResetRecord | null): asserts reset is PasswordResetRecord {
  if (!reset) {
    throw new ResetLinkNotFoundError();
  }
  if (reset.usedAt) {
    throw new ResetLinkUnusableError(LINK_USED_MESSAGE);
  }
  if (reset.expiresAt.getTime() <= Date.now()) {
    throw new ResetLinkUnusableError(LINK_EXPIRED_MESSAGE);
  }
}

export class PasswordResetService {
  constructor(private resetRepository: IPasswordResetRepository) {}

  async requestReset(email: string): Promise<void> {
    // Never taken from the request: a forged Origin would have the victim's token mailed to the
    // attacker's site.
    if (!process.env.APP_URL) {
      throw new Error('APP_URL is not configured');
    }
    const link = new URL(process.env.APP_URL);

    const normalisedEmail = normaliseEmail(email);
    const user = await this.resetRepository.findUserForReset(normalisedEmail);
    if (!user || !canUseEmail(user.userId)) {
      return;
    }

    // 32 random bytes cannot be guessed, so an unsalted SHA-256 is enough to store.
    const token = randomBytes(32).toString('base64url');
    const resetId = await this.resetRepository.claimLink(
      {
        userId: user.userId,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000),
      },
      RESET_COOLDOWN_MINUTES
    );
    if (resetId === null) {
      return;
    }

    link.searchParams.set('reset', token);
    try {
      await sendPasswordResetEmail(normalisedEmail, user.firstName, link.toString());
    } catch (err) {
      console.error(
        `[PasswordResetService] Reset email for user ${user.userId} failed:`,
        describeSendError(err)
      );
      await this.resetRepository.releaseLink(resetId);
      return;
    }

    // The email has gone, so failing here must not change the response.
    try {
      await this.resetRepository.expireOlderLinks(user.userId, resetId);
    } catch (err) {
      console.error(
        `[PasswordResetService] Expiring older links for user ${user.userId} failed:`,
        describeError(err)
      );
    }
  }

  // A pure read, so link-preview bots and StrictMode's double effect cannot use the link up.
  async validateReset(token: string): Promise<{ firstName: string }> {
    const reset = await this.resetRepository.findByTokenHash(hashToken(token));
    assertUsable(reset);
    return { firstName: reset.firstName };
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const tokenHash = hashToken(token);
    assertUsable(await this.resetRepository.findByTokenHash(tokenHash));
    const passwordHash = await hashPassword(password);

    // Stamped by the app, not the database, because authenticate compares it with tokens' iat,
    // which the app servers issue.
    const userId = await this.resetRepository.claimAndSetPassword(
      tokenHash,
      passwordHash,
      new Date()
    );
    if (userId === null) {
      assertUsable(await this.resetRepository.findByTokenHash(tokenHash));
      // The claim compared expires_at with the database's clock; if this server's clock disagrees,
      // the database's verdict stands.
      throw new ResetLinkUnusableError(LINK_EXPIRED_MESSAGE);
    }
  }
}
