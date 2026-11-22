import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  AccountDeactivatedError,
  AccountNotDeletableError,
  AuthService,
  EmailAlreadyRegisteredError,
  EmailChangeNotAllowedError,
  InvalidCredentialsError,
  SameEmailError,
  TooManyAttemptsError,
  UserNotFoundError,
} from '../src/services/AuthService';
import { RateLimitStatus } from '../src/services/RateLimitService';
import { DELETION_RETENTION_DAYS } from '@transaction-report/shared';
import { Users } from '../src/entities/Users';

jest.mock('bcryptjs');
jest.mock('jsonwebtoken');

const mockedBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;
const mockedJwt = jwt as jest.Mocked<typeof jwt>;

const IP = '192.0.2.1';

describe('AuthService', () => {
  let service: AuthService;
  let mockUsersRepo: {
    findOne: jest.Mock;
    update: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let mockRateLimitService: { checkRateLimit: jest.Mock; recordFailedAttempt: jest.Mock };
  let mockEmailVerification: {
    sendLink: jest.Mock;
    sendEmailChangeLink: jest.Mock;
    findPendingEmail: jest.Mock;
  };
  const ORIGINAL_SECRET = process.env.JWT_SECRET;

  const sampleUser: Partial<Users> = {
    user_id: 2,
    first_name: 'Demo',
    last_name: 'User',
    email: 'admin',
    password_hash: 'hashed-admin',
    is_active: true,
    deletion_requested_at: null,
    email_verified_at: new Date('2026-11-22T00:00:00Z'),
  };

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret';
    mockUsersRepo = {
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      count: jest.fn(),
      create: jest.fn(fields => fields),
      save: jest.fn(),
    };
    const mockDataSource = { getRepository: jest.fn(() => mockUsersRepo) } as any;
    mockRateLimitService = { checkRateLimit: jest.fn(), recordFailedAttempt: jest.fn() };
    mockEmailVerification = {
      sendLink: jest.fn().mockResolvedValue(undefined),
      sendEmailChangeLink: jest.fn().mockResolvedValue(undefined),
      findPendingEmail: jest.fn().mockResolvedValue(null),
    };
    service = new AuthService(mockDataSource, mockRateLimitService, mockEmailVerification);
    jest.clearAllMocks();
    mockRateLimitService.checkRateLimit.mockResolvedValue(RateLimitStatus.UnderMaxAttempts);
    mockRateLimitService.recordFailedAttempt.mockResolvedValue(RateLimitStatus.UnderMaxAttempts);
  });

  afterAll(() => {
    process.env.JWT_SECRET = ORIGINAL_SECRET;
  });

  describe('login (success)', () => {
    it('should return a signed token and the user identity on valid credentials', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('signed.jwt.token');

      const result = await service.login('admin', 'admin', IP);

      expect(result.token).toBe('signed.jwt.token');
      expect(result.user).toEqual({
        userId: 2,
        firstName: 'Demo',
        lastName: 'User',
        email: 'admin',
        emailVerified: true,
        pendingEmail: null,
        canDeleteAccount: false,
        canEmailReports: false,
        canSendFeedback: false,
      });
    });

    it('should look the user up by email', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('admin', 'admin', IP);

      expect(mockUsersRepo.findOne).toHaveBeenCalledWith({ where: { email: 'admin' } });
    });

    it('should accept a mixed-case email with surrounding whitespace', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('  Someone@Example.COM ', 'pw', IP);

      expect(mockUsersRepo.findOne).toHaveBeenCalledWith({
        where: { email: 'someone@example.com' },
      });
    });

    it('should compare the supplied password against the stored hash', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('admin', 'plaintext-pw', IP);

      expect(mockedBcrypt.compare).toHaveBeenCalledWith('plaintext-pw', 'hashed-admin');
    });

    it('should sign the token with the userId payload and a 7-day expiry', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('admin', 'admin', IP);

      expect(mockedJwt.sign).toHaveBeenCalledWith(
        { userId: 2 },
        'test-secret',
        { expiresIn: '7d' }
      );
    });
  });

  describe('login (failure)', () => {
    it('should throw InvalidCredentialsError when no user matches the email', async () => {
      mockUsersRepo.findOne.mockResolvedValue(null);

      await expect(service.login('nobody', 'pw', IP)).rejects.toThrow(InvalidCredentialsError);
      expect(mockedBcrypt.compare).not.toHaveBeenCalled();
    });

    it('should throw InvalidCredentialsError when the user has no password hash', async () => {
      mockUsersRepo.findOne.mockResolvedValue({ ...sampleUser, password_hash: null });

      await expect(service.login('admin', 'pw', IP)).rejects.toThrow(InvalidCredentialsError);
      expect(mockedBcrypt.compare).not.toHaveBeenCalled();
    });

    it('should throw InvalidCredentialsError when the password does not match', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login('admin', 'wrong', IP)).rejects.toThrow(InvalidCredentialsError);
      expect(mockedJwt.sign).not.toHaveBeenCalled();
    });

    it('should not leak whether it was the email or the password that was wrong', async () => {
      // both the "no user" and "bad password" paths surface the same message
      mockUsersRepo.findOne.mockResolvedValue(null);
      const noUser = await service.login('x', 'y', IP).catch(e => e.message);

      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);
      const badPw = await service.login('admin', 'y', IP).catch(e => e.message);

      expect(noUser).toBe(badPw);
      expect(noUser).toBe('Invalid email or password');
    });

    it('should throw a configuration error when JWT_SECRET is not set', async () => {
      delete process.env.JWT_SECRET;
      // Credentials are checked before the token is signed, so a valid user is needed to
      // reach the point where the missing secret surfaces.
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.login('admin', 'admin', IP)).rejects.toThrow('JWT_SECRET is not configured');
    });
  });

  describe('getProfile', () => {
    it('should return the profile for an existing user', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);

      const profile = await service.getProfile(2);

      expect(profile).toEqual({
        userId: 2,
        firstName: 'Demo',
        lastName: 'User',
        email: 'admin',
        emailVerified: true,
        pendingEmail: null,
        canDeleteAccount: false,
        canEmailReports: false,
        canSendFeedback: false,
      });
      expect(mockUsersRepo.findOne).toHaveBeenCalledWith({ where: { user_id: 2 } });
    });

    it('should report an unverified email and the address waiting to be confirmed', async () => {
      mockUsersRepo.findOne.mockResolvedValue({ ...sampleUser, email_verified_at: null });
      mockEmailVerification.findPendingEmail.mockResolvedValue('fixed@example.com');

      const profile = await service.getProfile(2);

      expect(profile.emailVerified).toBe(false);
      expect(profile.pendingEmail).toBe('fixed@example.com');
      expect(mockEmailVerification.findPendingEmail).toHaveBeenCalledWith(2, 'admin');
    });

    it('should trim surrounding whitespace from the names', async () => {
      mockUsersRepo.findOne.mockResolvedValue({
        ...sampleUser,
        first_name: 'David\t',
        last_name: ' Oduntan ',
      });

      const profile = await service.getProfile(1);

      expect(profile.firstName).toBe('David');
      expect(profile.lastName).toBe('Oduntan');
    });

    it('should throw UserNotFoundError when the user does not exist', async () => {
      mockUsersRepo.findOne.mockResolvedValue(null);

      await expect(service.getProfile(999)).rejects.toThrow(UserNotFoundError);
    });
  });

  describe('login (deactivated account)', () => {
    const deletionRequestedAt = new Date('2026-01-10T00:00:00.000Z');
    const deactivated = {
      ...sampleUser,
      is_active: false,
      deletion_requested_at: deletionRequestedAt,
    };

    it('should reject a deactivated account with the date its retention ends', async () => {
      mockUsersRepo.findOne.mockResolvedValue(deactivated);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);

      const expectedRetentionEnd = new Date(deletionRequestedAt);
      expectedRetentionEnd.setDate(expectedRetentionEnd.getDate() + DELETION_RETENTION_DAYS);

      await expect(service.login('admin', 'admin', IP)).rejects.toThrow(AccountDeactivatedError);
      await expect(service.login('admin', 'admin', IP)).rejects.toMatchObject({
        retentionEndsAt: expectedRetentionEnd,
      });
    });

    it('should report no retention end when the account was disabled without a request', async () => {
      mockUsersRepo.findOne.mockResolvedValue({
        ...sampleUser,
        is_active: false,
        deletion_requested_at: null,
      });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.login('admin', 'admin', IP)).rejects.toMatchObject({
        retentionEndsAt: null,
      });
    });

    it('should report invalid credentials before it reports deactivation', async () => {
      mockUsersRepo.findOne.mockResolvedValue(deactivated);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login('admin', 'wrong', IP)).rejects.toThrow(InvalidCredentialsError);
    });
  });

  describe('rate limiting', () => {
    it.each([
      ['login', (svc: AuthService) => svc.login('admin', 'admin', IP)],
      ['reactivate', (svc: AuthService) => svc.reactivate('admin', 'admin', IP)],
    ])('%s should refuse a blocked IP before looking up the user or checking the password', async (_label, call) => {
      mockRateLimitService.checkRateLimit.mockResolvedValue(RateLimitStatus.MaxAttemptsReached);

      await expect(call(service)).rejects.toThrow(TooManyAttemptsError);
      expect(mockRateLimitService.checkRateLimit).toHaveBeenCalledWith(IP);
      expect(mockUsersRepo.findOne).not.toHaveBeenCalled();
      expect(mockedBcrypt.compare).not.toHaveBeenCalled();
    });

    it('should record a failed attempt when no user matches the email', async () => {
      mockUsersRepo.findOne.mockResolvedValue(null);

      await expect(service.login('nobody', 'pw', IP)).rejects.toThrow(InvalidCredentialsError);
      expect(mockRateLimitService.recordFailedAttempt).toHaveBeenCalledWith(IP);
    });

    it.each([
      ['login', (svc: AuthService) => svc.login('admin', 'wrong', IP)],
      ['reactivate', (svc: AuthService) => svc.reactivate('admin', 'wrong', IP)],
    ])('%s should record a failed attempt on a wrong password', async (_label, call) => {
      mockUsersRepo.findOne.mockResolvedValue({ ...sampleUser, deletion_requested_at: new Date() });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(call(service)).rejects.toThrow(InvalidCredentialsError);
      expect(mockRateLimitService.recordFailedAttempt).toHaveBeenCalledWith(IP);
    });

    it('should not record an attempt on a successful login', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('admin', 'admin', IP);

      expect(mockRateLimitService.recordFailedAttempt).not.toHaveBeenCalled();
    });

    it('should not record an attempt for a deactivated account with the right password', async () => {
      mockUsersRepo.findOne.mockResolvedValue({
        ...sampleUser,
        is_active: false,
        deletion_requested_at: new Date(),
      });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.login('admin', 'admin', IP)).rejects.toThrow(AccountDeactivatedError);
      expect(mockRateLimitService.recordFailedAttempt).not.toHaveBeenCalled();
    });
  });

  describe('last login', () => {
    it('should stamp last_login_at on a successful login', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('admin', 'admin', IP);

      expect(mockUsersRepo.update).toHaveBeenCalledWith(
        { user_id: 2 },
        { last_login_at: expect.any(Date) },
      );
    });

    it.each([
      ['an unknown email', () => mockUsersRepo.findOne.mockResolvedValue(null)],
      [
        'a wrong password',
        () => {
          mockUsersRepo.findOne.mockResolvedValue(sampleUser);
          (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);
        },
      ],
      [
        'a deactivated account',
        () => {
          mockUsersRepo.findOne.mockResolvedValue({ ...sampleUser, is_active: false });
          (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
        },
      ],
      [
        'a rate-limited IP',
        () => mockRateLimitService.checkRateLimit.mockResolvedValue(RateLimitStatus.MaxAttemptsReached),
      ],
      [
        'a missing JWT secret',
        () => {
          delete process.env.JWT_SECRET;
          mockUsersRepo.findOne.mockResolvedValue(sampleUser);
          (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
        },
      ],
    ])('should not stamp last_login_at for %s', async (_label, arrange) => {
      arrange();

      await expect(service.login('admin', 'pw', IP)).rejects.toThrow();
      expect(mockUsersRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('requestDeletion', () => {
    it('should deactivate the account and stamp the deletion clock', async () => {
      await service.requestDeletion(5);

      expect(mockUsersRepo.update).toHaveBeenCalledWith(
        { user_id: 5 },
        expect.objectContaining({ is_active: false, deletion_requested_at: expect.any(Date) }),
      );
    });

    it.each([
      ['the owner', 1],
      ['the demo account', 2],
    ])('should refuse to delete %s', async (_label, userId) => {
      await expect(service.requestDeletion(userId)).rejects.toThrow(AccountNotDeletableError);
      expect(mockUsersRepo.update).not.toHaveBeenCalled();
    });

    it('should throw when the user does not exist', async () => {
      mockUsersRepo.update.mockResolvedValue({ affected: 0 });

      await expect(service.requestDeletion(99)).rejects.toThrow(UserNotFoundError);
    });
  });

  describe('reactivate', () => {
    it('should clear both deletion columns and return a token', async () => {
      mockUsersRepo.findOne.mockResolvedValue({
        ...sampleUser,
        is_active: false,
        deletion_requested_at: new Date(),
      });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('signed.jwt.token');

      const result = await service.reactivate('admin', 'admin', IP);

      expect(mockUsersRepo.update).toHaveBeenCalledWith(
        { user_id: 2 },
        { is_active: true, deletion_requested_at: null, last_login_at: expect.any(Date) },
      );
      expect(result.token).toBe('signed.jwt.token');
    });

    it('should refuse an account with no pending deletion', async () => {
      mockUsersRepo.findOne.mockResolvedValue({
        ...sampleUser,
        is_active: false,
        deletion_requested_at: null,
      });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.reactivate('admin', 'admin', IP)).rejects.toThrow(InvalidCredentialsError);
      expect(mockUsersRepo.update).not.toHaveBeenCalled();
    });

    it('should reject a wrong password without reactivating', async () => {
      mockUsersRepo.findOne.mockResolvedValue({ ...sampleUser, is_active: false });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.reactivate('admin', 'wrong', IP)).rejects.toThrow(InvalidCredentialsError);
      expect(mockUsersRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('isEmailAvailable', () => {
    it('should report an unused email as available without recording an attempt', async () => {
      mockUsersRepo.count.mockResolvedValue(0);

      await expect(service.isEmailAvailable('new@example.com', IP)).resolves.toBe(true);
      expect(mockRateLimitService.recordFailedAttempt).not.toHaveBeenCalled();
    });

    it('should report a taken email as unavailable and record an attempt', async () => {
      mockUsersRepo.count.mockResolvedValue(1);

      await expect(service.isEmailAvailable('taken@example.com', IP)).resolves.toBe(false);
      expect(mockRateLimitService.recordFailedAttempt).toHaveBeenCalledWith(IP);
    });

    it('should look the email up normalised', async () => {
      mockUsersRepo.count.mockResolvedValue(0);

      await service.isEmailAvailable(' Taken@Example.com ', IP);

      expect(mockUsersRepo.count).toHaveBeenCalledWith({ where: { email: 'taken@example.com' } });
    });

    it('should refuse a blocked IP before looking anything up', async () => {
      mockRateLimitService.checkRateLimit.mockResolvedValue(RateLimitStatus.MaxAttemptsReached);

      await expect(service.isEmailAvailable('new@example.com', IP)).rejects.toThrow(
        TooManyAttemptsError,
      );
      expect(mockUsersRepo.count).not.toHaveBeenCalled();
    });
  });

  describe('requestEmailChange', () => {
    const owner = {
      ...sampleUser,
      user_id: 7,
      first_name: ' Sam ',
      email: 'sam@example.com',
    };

    beforeEach(() => {
      mockUsersRepo.findOne.mockResolvedValue(owner);
      mockUsersRepo.count.mockResolvedValue(0);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
    });

    it('should send a link to the normalised new address', async () => {
      await expect(
        service.requestEmailChange(7, '  New@Example.COM ', 'Passw0rd!', IP),
      ).resolves.toEqual({ sentTo: 'new@example.com' });

      expect(mockUsersRepo.count).toHaveBeenCalledWith({ where: { email: 'new@example.com' } });
      expect(mockEmailVerification.sendEmailChangeLink).toHaveBeenCalledWith(
        { userId: 7, firstName: 'Sam', email: 'sam@example.com', emailVerified: true },
        'new@example.com',
      );
    });

    it('should pass on that the account is still unverified', async () => {
      mockUsersRepo.findOne.mockResolvedValue({ ...owner, email_verified_at: null });

      await service.requestEmailChange(7, 'new@example.com', 'Passw0rd!', IP);

      expect(mockEmailVerification.sendEmailChangeLink.mock.calls[0][0].emailVerified).toBe(false);
    });

    it('should reject a wrong password as a failed attempt, before sending anything', async () => {
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.requestEmailChange(7, 'new@example.com', 'wrong', IP),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);

      expect(mockRateLimitService.recordFailedAttempt).toHaveBeenCalledWith(IP);
      expect(mockEmailVerification.sendEmailChangeLink).not.toHaveBeenCalled();
    });

    it('should refuse a rate-limited IP without checking the password', async () => {
      mockRateLimitService.checkRateLimit.mockResolvedValue(RateLimitStatus.MaxAttemptsReached);

      await expect(
        service.requestEmailChange(7, 'new@example.com', 'Passw0rd!', IP),
      ).rejects.toBeInstanceOf(TooManyAttemptsError);

      expect(mockedBcrypt.compare).not.toHaveBeenCalled();
    });

    it('should reject an address another account has, as a failed attempt', async () => {
      mockUsersRepo.count.mockResolvedValue(1);

      await expect(
        service.requestEmailChange(7, 'taken@example.com', 'Passw0rd!', IP),
      ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);

      expect(mockRateLimitService.recordFailedAttempt).toHaveBeenCalledWith(IP);
      expect(mockEmailVerification.sendEmailChangeLink).not.toHaveBeenCalled();
    });

    it('should reject the address the account already has', async () => {
      await expect(
        service.requestEmailChange(7, 'SAM@example.com', 'Passw0rd!', IP),
      ).rejects.toBeInstanceOf(SameEmailError);
    });

    it('should refuse the demo account', async () => {
      await expect(
        service.requestEmailChange(2, 'new@example.com', 'admin', IP),
      ).rejects.toBeInstanceOf(EmailChangeNotAllowedError);

      expect(mockUsersRepo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('register', () => {
    const input = {
      firstName: ' New ',
      lastName: ' Person ',
      email: ' New.Person@Example.com ',
      password: 'Abcdefg1',
    };

    beforeEach(() => {
      (mockedBcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (mockedJwt.sign as jest.Mock).mockReturnValue('signed.jwt.token');
      mockUsersRepo.save.mockImplementation(async user => ({ ...user, user_id: 42 }));
    });

    it('should store a bcrypt hash, the trimmed names and the normalised email', async () => {
      await service.register(input, IP);

      expect(mockedBcrypt.hash).toHaveBeenCalledWith('Abcdefg1', 10);
      expect(mockUsersRepo.save).toHaveBeenCalledWith({
        first_name: 'New',
        last_name: 'Person',
        email: 'new.person@example.com',
        password_hash: 'hashed-pw',
        last_login_at: expect.any(Date),
      });
    });

    it('should sign the new user in', async () => {
      const result = await service.register(input, IP);

      expect(mockedJwt.sign).toHaveBeenCalledWith({ userId: 42 }, 'test-secret', { expiresIn: '7d' });
      expect(result).toEqual({
        token: 'signed.jwt.token',
        user: {
          userId: 42,
          firstName: 'New',
          lastName: 'Person',
          email: 'new.person@example.com',
          emailVerified: false,
          pendingEmail: null,
          canDeleteAccount: true,
          canEmailReports: true,
          canSendFeedback: true,
        },
      });
    });

    it('should send the new user a link to confirm their email', async () => {
      await service.register(input, IP);

      expect(mockEmailVerification.sendLink).toHaveBeenCalledWith(
        { userId: 42, firstName: 'New' },
        'new.person@example.com',
      );
    });

    it('should still create the account when the confirmation link cannot be sent', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      mockEmailVerification.sendLink.mockRejectedValue(new Error('SES down'));

      const result = await service.register(input, IP);

      errorSpy.mockRestore();
      expect(result.token).toBe('signed.jwt.token');
      expect(result.user.emailVerified).toBe(false);
    });

    it.each([
      ['a top-level code', { code: '23505' }],
      ['a driver error code', { driverError: { code: '23505' } }],
    ])('should map a unique violation with %s to EmailAlreadyRegisteredError', async (_label, error) => {
      mockUsersRepo.save.mockRejectedValue(error);

      await expect(service.register(input, IP)).rejects.toThrow(EmailAlreadyRegisteredError);
      expect(mockRateLimitService.recordFailedAttempt).toHaveBeenCalledWith(IP);
      expect(mockEmailVerification.sendLink).not.toHaveBeenCalled();
    });

    it('should rethrow any other database error', async () => {
      mockUsersRepo.save.mockRejectedValue(new Error('connection lost'));

      await expect(service.register(input, IP)).rejects.toThrow('connection lost');
    });

    it('should refuse a blocked IP before hashing or inserting', async () => {
      mockRateLimitService.checkRateLimit.mockResolvedValue(RateLimitStatus.MaxAttemptsReached);

      await expect(service.register(input, IP)).rejects.toThrow(TooManyAttemptsError);
      expect(mockedBcrypt.hash).not.toHaveBeenCalled();
      expect(mockUsersRepo.save).not.toHaveBeenCalled();
    });
  });
});
