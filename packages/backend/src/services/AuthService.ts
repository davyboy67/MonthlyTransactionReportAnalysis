import { Repository, DataSource } from 'typeorm';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Users } from '../entities/Users';
import { DELETION_RETENTION_DAYS } from '@transaction-report/shared';
import { IRateLimitService, RateLimitStatus } from './RateLimitService';

// password hash generation
// node -e "console.log(require('bcryptjs').hashSync('admin', 10))"

export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid email or password');
    this.name = 'InvalidCredentialsError';
  }
}

export interface UserProfile {
  userId: number;
  firstName: string;
  lastName: string;
  payDay: number;
  isOwner: boolean;
  canDeleteAccount: boolean;
  canEmailReports: boolean;
}

export interface LoginResult {
  token: string;
  user: UserProfile;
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

export class AccountNotDeletableError extends Error {
  constructor() {
    super('This account cannot be deleted');
    this.name = 'AccountNotDeletableError';
  }
}

const TOKEN_EXPIRY = '7d';

// Creating invites is restricted to this user. A single owner is the whole access model, so
// there is no role column -- see requireOwner middleware.
export const OWNER_USER_ID = 1;

export const DEMO_USER_ID = 2;

// The owner is referenced NOT NULL by user_invites.created_by; the demo account is a shared
// public login.
export const UNDELETABLE_USER_IDS = [OWNER_USER_ID, DEMO_USER_ID];

// The demo account's email is "admin", and anyone can sign in to it.
export function canEmailReports(userId: number): boolean {
  return userId !== DEMO_USER_ID;
}

function retentionEndFor(requestedAt: Date | null): Date | null {
  if (!requestedAt) {
    return null;
  }
  const end = new Date(requestedAt);
  end.setDate(end.getDate() + DELETION_RETENTION_DAYS);
  return end;
}

function toProfile(user: Users): UserProfile {
  return {
    userId: user.user_id,
    firstName: user.first_name.trim(),
    lastName: user.last_name.trim(),
    payDay: user.pay_day,
    isOwner: user.user_id === OWNER_USER_ID,
    canDeleteAccount: !UNDELETABLE_USER_IDS.includes(user.user_id),
    canEmailReports: canEmailReports(user.user_id),
  };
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

  constructor(dataSource: DataSource, rateLimitService: IRateLimitService) {
    this.usersRepository = dataSource.getRepository(Users);
    this.rateLimitService = rateLimitService;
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
      where: { email },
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
      user: toProfile(user),
    };
  }

  async getProfile(userId: number): Promise<UserProfile> {
    const user = await this.usersRepository.findOne({
      where: { user_id: userId },
    });

    if (!user) {
      throw new UserNotFoundError();
    }

    return toProfile(user);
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

    const user = await this.usersRepository.findOne({ where: { email } });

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
      user: toProfile(user),
    };
  }

  async updatePayDay(userId: number, payDay: number): Promise<UserProfile> {
    const result = await this.usersRepository.update({ user_id: userId }, { pay_day: payDay });
    if (result.affected === 0) {
      throw new UserNotFoundError();
    }
    return this.getProfile(userId);
  }
}
