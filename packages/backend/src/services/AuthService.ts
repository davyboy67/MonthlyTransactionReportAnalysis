import { Repository, DataSource } from 'typeorm';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Users } from '../entities/Users';
import { DELETION_RETENTION_DAYS, EMAIL_TAKEN_MESSAGE } from '@transaction-report/shared';
import { IRateLimitService, RateLimitStatus } from './RateLimitService';
import { describeError } from './describeError';
import type { EmailVerificationService } from './EmailVerificationService';

type EmailLinks = Pick<
  EmailVerificationService,
  'sendLink' | 'sendEmailChangeLink' | 'findPendingEmail'
>;

// password hash generation
// node -e "console.log(require('bcryptjs').hashSync('admin', 10))"

export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid email or password');
    this.name = 'InvalidCredentialsError';
  }
}

export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super(EMAIL_TAKEN_MESSAGE);
    this.name = 'EmailAlreadyRegisteredError';
  }
}

export interface UserProfile {
  userId: number;
  firstName: string;
  lastName: string;
  email: string;
  emailVerified: boolean;
  pendingEmail: string | null;
  canDeleteAccount: boolean;
  canEmailReports: boolean;
  canSendFeedback: boolean;
}

export interface LoginResult {
  token: string;
  user: UserProfile;
}

export interface RegisterInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

export class UserNotFoundError extends Error {
  constructor() {
    super('User not found');
    this.name = 'UserNotFoundError';
  }
}

export class AccountDeactivatedError extends Error {
  // Null when the account was disabled without a deletion request (only possible via manual
  // SQL): nothing is then scheduled for erasure, so there is no date to show.
  readonly retentionEndsAt: Date | null;

  constructor(retentionEndsAt: Date | null) {
    super('This account has been deactivated');
    this.name = 'AccountDeactivatedError';
    this.retentionEndsAt = retentionEndsAt;
  }
}

export class TooManyAttemptsError extends Error {
  constructor() {
    super('Too many failed attempts. Please try again later.');
    this.name = 'TooManyAttemptsError';
  }
}

export class SameEmailError extends Error {
  constructor() {
    super('This is already your email address');
    this.name = 'SameEmailError';
  }
}

export class EmailChangeNotAllowedError extends Error {
  constructor() {
    super('This account cannot change its email');
    this.name = 'EmailChangeNotAllowedError';
  }
}

export class AccountNotDeletableError extends Error {
  constructor() {
    super('This account cannot be deleted');
    this.name = 'AccountNotDeletableError';
  }
}

const TOKEN_EXPIRY = '7d';

export const OWNER_USER_ID = 1;

export const DEMO_USER_ID = 2;

// The owner's account holds the real data; the demo account is a shared public login.
export const UNDELETABLE_USER_IDS = [OWNER_USER_ID, DEMO_USER_ID];

// The demo account's email is "admin", and anyone can sign in to it, so it can neither receive
// email nor be trusted to send any.
export function canUseEmail(userId: number): boolean {
  return userId !== DEMO_USER_ID;
}

export const canEmailReports = canUseEmail;
export const canSendFeedback = canUseEmail;

function retentionEndFor(requestedAt: Date | null): Date | null {
  if (!requestedAt) {
    return null;
  }
  const end = new Date(requestedAt);
  end.setDate(end.getDate() + DELETION_RETENTION_DAYS);
  return end;
}

function toProfile(user: Users, pendingEmail: string | null): UserProfile {
  return {
    userId: user.user_id,
    firstName: user.first_name.trim(),
    lastName: user.last_name.trim(),
    email: user.email,
    emailVerified: Boolean(user.email_verified_at),
    pendingEmail,
    canDeleteAccount: !UNDELETABLE_USER_IDS.includes(user.user_id),
    canEmailReports: canEmailReports(user.user_id),
    canSendFeedback: canSendFeedback(user.user_id),
  };
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isUniqueViolation(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const driverCode = (error as { driverError?: { code?: string } })?.driverError?.code;
  return code === '23505' || driverCode === '23505';
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export function signToken(userId: number): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign({ userId }, secret, { expiresIn: TOKEN_EXPIRY });
}

export class AuthService {
  private usersRepository: Repository<Users>;
  private rateLimitService: IRateLimitService;
  private emailVerification: EmailLinks;

  constructor(dataSource: DataSource, rateLimitService: IRateLimitService, emailVerification: EmailLinks) {
    this.usersRepository = dataSource.getRepository(Users);
    this.rateLimitService = rateLimitService;
    this.emailVerification = emailVerification;
  }

  private async toProfile(user: Users): Promise<UserProfile> {
    return toProfile(user, await this.emailVerification.findPendingEmail(user.user_id, user.email));
  }

  private async assertNotRateLimited(ipAddress: string): Promise<void> {
    const status = await this.rateLimitService.checkRateLimit(ipAddress);
    if (status === RateLimitStatus.MaxAttemptsReached) {
      throw new TooManyAttemptsError();
    }
  }

  private async rejectCredentials(ipAddress: string): Promise<never> {
    await this.rateLimitService.recordFailedAttempt(ipAddress);
    throw new InvalidCredentialsError();
  }

  async login(email: string, password: string, ipAddress: string): Promise<LoginResult> {
    await this.assertNotRateLimited(ipAddress);

    const user = await this.usersRepository.findOne({
      where: { email: normaliseEmail(email) },
    });

    if (!user || !user.password_hash) {
      return this.rejectCredentials(ipAddress);
    }

    const matches = await bcrypt.compare(password, user.password_hash);
    if (!matches) {
      return this.rejectCredentials(ipAddress);
    }

    // Checked after the password, so the endpoint cannot be used to probe which accounts exist.
    if (!user.is_active) {
      throw new AccountDeactivatedError(retentionEndFor(user.deletion_requested_at));
    }

    const token = signToken(user.user_id);
    await this.usersRepository.update({ user_id: user.user_id }, { last_login_at: new Date() });

    return {
      token,
      user: await this.toProfile(user),
    };
  }

  async isEmailAvailable(email: string, ipAddress: string): Promise<boolean> {
    await this.assertNotRateLimited(ipAddress);

    const count = await this.usersRepository.count({ where: { email: normaliseEmail(email) } });
    if (count > 0) {
      await this.rateLimitService.recordFailedAttempt(ipAddress);
      return false;
    }
    return true;
  }

  async register(input: RegisterInput, ipAddress: string): Promise<LoginResult> {
    await this.assertNotRateLimited(ipAddress);

    const passwordHash = await hashPassword(input.password);

    let user: Users;
    try {
      user = await this.usersRepository.save(
        this.usersRepository.create({
          first_name: input.firstName.trim(),
          last_name: input.lastName.trim(),
          email: normaliseEmail(input.email),
          password_hash: passwordHash,
          last_login_at: new Date(),
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        await this.rateLimitService.recordFailedAttempt(ipAddress);
        throw new EmailAlreadyRegisteredError();
      }
      throw error;
    }

    // The account exists either way; the confirm-your-email screen can send another link.
    try {
      await this.emailVerification.sendLink(
        { userId: user.user_id, firstName: user.first_name },
        user.email,
      );
    } catch (error) {
      console.error(
        `[AuthService] Verification link for new user ${user.user_id} failed:`,
        describeError(error),
      );
    }

    return {
      token: signToken(user.user_id),
      user: toProfile(user, null),
    };
  }

  async requestEmailChange(
    userId: number,
    newEmail: string,
    password: string,
    ipAddress: string,
  ): Promise<{ sentTo: string }> {
    if (!canUseEmail(userId)) {
      throw new EmailChangeNotAllowedError();
    }
    await this.assertNotRateLimited(ipAddress);

    const user = await this.usersRepository.findOne({ where: { user_id: userId } });
    if (!user) {
      throw new UserNotFoundError();
    }
    if (!user.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
      return this.rejectCredentials(ipAddress);
    }

    const sentTo = normaliseEmail(newEmail);
    if (sentTo === user.email) {
      throw new SameEmailError();
    }
    if (!(await this.isEmailAvailable(sentTo, ipAddress))) {
      throw new EmailAlreadyRegisteredError();
    }

    await this.emailVerification.sendEmailChangeLink(
      {
        userId,
        firstName: user.first_name.trim(),
        email: user.email,
        emailVerified: Boolean(user.email_verified_at),
      },
      sentTo,
    );
    return { sentTo };
  }

  async getProfile(userId: number): Promise<UserProfile> {
    const user = await this.usersRepository.findOne({
      where: { user_id: userId },
    });

    if (!user) {
      throw new UserNotFoundError();
    }

    return this.toProfile(user);
  }

  async requestDeletion(userId: number): Promise<void> {
    if (UNDELETABLE_USER_IDS.includes(userId)) {
      throw new AccountNotDeletableError();
    }

    const result = await this.usersRepository.update(
      { user_id: userId },
      { is_active: false, deletion_requested_at: new Date() },
    );

    if (result.affected === 0) {
      throw new UserNotFoundError();
    }
  }

  async reactivate(email: string, password: string, ipAddress: string): Promise<LoginResult> {
    await this.assertNotRateLimited(ipAddress);

    const user = await this.usersRepository.findOne({ where: { email: normaliseEmail(email) } });

    if (!user || !user.password_hash) {
      return this.rejectCredentials(ipAddress);
    }

    const matches = await bcrypt.compare(password, user.password_hash);
    if (!matches) {
      return this.rejectCredentials(ipAddress);
    }

    // Otherwise this is a second login route that bypasses the is_active gate.
    if (!user.deletion_requested_at) {
      throw new InvalidCredentialsError();
    }

    await this.usersRepository.update(
      { user_id: user.user_id },
      { is_active: true, deletion_requested_at: null, last_login_at: new Date() },
    );

    user.is_active = true;
    user.deletion_requested_at = null;

    return {
      token: signToken(user.user_id),
      user: await this.toProfile(user),
    };
  }
}
