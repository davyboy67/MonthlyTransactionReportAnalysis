import type {
  EmailVerificationRecord,
  IEmailVerificationRepository,
  VerificationUser,
} from '../repositories/emailVerificationRepository';
import {
  canUseEmail,
  EmailAlreadyRegisteredError,
  EmailChangeNotAllowedError,
  isUniqueViolation,
  UserNotFoundError,
} from './AuthService';
import { describeError } from './describeError';
import { sendEmailChangeNoticeEmail, sendEmailVerificationEmail } from './EmailService';
import { describeSendError } from './sendError';
import { appUrl, hashToken, newLinkToken } from './singleUseLink';

export const VERIFY_TTL_HOURS = 24;
export const VERIFY_COOLDOWN_MINUTES = 1;

const LINK_USED_MESSAGE = 'This confirmation link has already been used';
const LINK_EXPIRED_MESSAGE = 'This confirmation link has expired';

export class VerificationLinkNotFoundError extends Error {
  constructor() {
    super('This confirmation link is not valid');
    this.name = 'VerificationLinkNotFoundError';
  }
}

export class VerificationLinkUnusableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VerificationLinkUnusableError';
  }
}

export class VerificationCooldownError extends Error {
  constructor() {
    super('We sent a link a moment ago. Please wait a minute before asking for another.');
    this.name = 'VerificationCooldownError';
  }
}

export class VerificationEmailNotSentError extends Error {
  constructor() {
    super('We could not send the email. Please try again.');
    this.name = 'VerificationEmailNotSentError';
  }
}

export class EmailAlreadyVerifiedError extends Error {
  constructor() {
    super('Your email is already confirmed');
    this.name = 'EmailAlreadyVerifiedError';
  }
}

function assertUsable(
  verification: EmailVerificationRecord | null
): asserts verification is EmailVerificationRecord {
  if (!verification) {
    throw new VerificationLinkNotFoundError();
  }
  if (verification.usedAt) {
    throw new VerificationLinkUnusableError(LINK_USED_MESSAGE);
  }
  if (verification.expiresAt.getTime() <= Date.now()) {
    throw new VerificationLinkUnusableError(LINK_EXPIRED_MESSAGE);
  }
}

export class EmailVerificationService {
  constructor(private verificationRepository: IEmailVerificationRepository) {}

  async sendLink(user: { userId: number; firstName: string }, email: string): Promise<void> {
    const link = appUrl();

    const token = newLinkToken();
    const verificationId = await this.verificationRepository.claimLink(
      {
        userId: user.userId,
        email,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + VERIFY_TTL_HOURS * 60 * 60 * 1000),
      },
      VERIFY_COOLDOWN_MINUTES
    );
    if (verificationId === null) {
      throw new VerificationCooldownError();
    }

    link.searchParams.set('verify', token);
    try {
      await sendEmailVerificationEmail(email, user.firstName, link.toString());
    } catch (err) {
      console.error(
        `[EmailVerificationService] Verification email for user ${user.userId} failed:`,
        describeSendError(err)
      );
      await this.verificationRepository.releaseLink(verificationId);
      throw new VerificationEmailNotSentError();
    }

    // The email has gone, so failing here must not change the response.
    try {
      await this.verificationRepository.expireOlderLinks(user.userId, verificationId);
    } catch (err) {
      console.error(
        `[EmailVerificationService] Expiring older links for user ${user.userId} failed:`,
        describeError(err)
      );
    }
  }

  async findPendingEmail(userId: number, currentEmail: string): Promise<string | null> {
    const outstanding = await this.verificationRepository.findOutstandingEmail(userId);
    return outstanding !== null && outstanding !== currentEmail ? outstanding : null;
  }

  async resend(userId: number): Promise<{ sentTo: string }> {
    if (!canUseEmail(userId)) {
      throw new EmailChangeNotAllowedError();
    }
    const user = await this.findUser(userId);

    const pendingEmail = await this.findPendingEmail(userId, user.email);
    if (!pendingEmail && user.emailVerified) {
      throw new EmailAlreadyVerifiedError();
    }

    const sentTo = pendingEmail ?? user.email;
    await this.sendLink(user, sentTo);
    return { sentTo };
  }

  async sendEmailChangeLink(user: VerificationUser, newEmail: string): Promise<void> {
    await this.sendLink(user, newEmail);

    // At signup the current address may be a typo, so it may not belong to this user.
    if (user.emailVerified) {
      try {
        await sendEmailChangeNoticeEmail(user.email, user.firstName, newEmail);
      } catch (err) {
        console.error(
          `[EmailVerificationService] Change notice for user ${user.userId} failed:`,
          describeSendError(err)
        );
      }
    }
  }

  // A pure read, so link-preview bots and mail scanners cannot use the link up.
  async validateLink(token: string): Promise<{ firstName: string; email: string }> {
    const verification = await this.verificationRepository.findByTokenHash(hashToken(token));
    assertUsable(verification);
    return { firstName: verification.firstName, email: verification.email };
  }

  async confirm(token: string): Promise<void> {
    const tokenHash = hashToken(token);
    assertUsable(await this.verificationRepository.findByTokenHash(tokenHash));

    let userId: number | null;
    try {
      userId = await this.verificationRepository.claimAndApplyEmail(tokenHash);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new EmailAlreadyRegisteredError();
      }
      throw err;
    }
    if (userId === null) {
      assertUsable(await this.verificationRepository.findByTokenHash(tokenHash));
      // The claim compared expires_at with the database's clock; if this server's clock disagrees,
      // the database's verdict stands.
      throw new VerificationLinkUnusableError(LINK_EXPIRED_MESSAGE);
    }
  }

  private async findUser(userId: number): Promise<VerificationUser> {
    const user = await this.verificationRepository.findUser(userId);
    if (!user) {
      throw new UserNotFoundError();
    }
    return user;
  }
}
