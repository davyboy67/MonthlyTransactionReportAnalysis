import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  AccountDeactivatedError,
  AccountNotDeletableError,
  AuthService,
  InvalidCredentialsError,
  UserNotFoundError,
} from '../src/services/AuthService';
import { DELETION_RETENTION_DAYS } from '@transaction-report/shared';
import { Users } from '../src/entities/Users';

jest.mock('bcryptjs');
jest.mock('jsonwebtoken');

const mockedBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;
const mockedJwt = jwt as jest.Mocked<typeof jwt>;

describe('AuthService', () => {
  let service: AuthService;
  let mockUsersRepo: { findOne: jest.Mock; update: jest.Mock };
  const ORIGINAL_SECRET = process.env.JWT_SECRET;

  const sampleUser: Partial<Users> = {
    user_id: 2,
    first_name: 'Demo',
    last_name: 'User',
    email: 'admin',
    password_hash: 'hashed-admin',
    pay_day: 26,
    is_active: true,
    deletion_requested_at: null,
  };

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret';
    mockUsersRepo = { findOne: jest.fn(), update: jest.fn().mockResolvedValue({ affected: 1 }) };
    const mockDataSource = { getRepository: jest.fn(() => mockUsersRepo) } as any;
    service = new AuthService(mockDataSource);
    jest.clearAllMocks();
  });

  afterAll(() => {
    process.env.JWT_SECRET = ORIGINAL_SECRET;
  });

  describe('login (success)', () => {
    it('should return a signed token and the user identity on valid credentials', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('signed.jwt.token');

      const result = await service.login('admin', 'admin');

      expect(result.token).toBe('signed.jwt.token');
      expect(result.user).toEqual({
        userId: 2,
        firstName: 'Demo',
        lastName: 'User',
        payDay: 26,
        isOwner: false,
        canDeleteAccount: false,
        canEmailReports: false,
      });
    });

    it('should look the user up by email', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('admin', 'admin');

      expect(mockUsersRepo.findOne).toHaveBeenCalledWith({ where: { email: 'admin' } });
    });

    it('should compare the supplied password against the stored hash', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('admin', 'plaintext-pw');

      expect(mockedBcrypt.compare).toHaveBeenCalledWith('plaintext-pw', 'hashed-admin');
    });

    it('should sign the token with the userId payload and a 7-day expiry', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedJwt.sign as jest.Mock).mockReturnValue('t');

      await service.login('admin', 'admin');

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

      await expect(service.login('nobody', 'pw')).rejects.toThrow(InvalidCredentialsError);
      expect(mockedBcrypt.compare).not.toHaveBeenCalled();
    });

    it('should throw InvalidCredentialsError when the user has no password hash', async () => {
      mockUsersRepo.findOne.mockResolvedValue({ ...sampleUser, password_hash: null });

      await expect(service.login('admin', 'pw')).rejects.toThrow(InvalidCredentialsError);
      expect(mockedBcrypt.compare).not.toHaveBeenCalled();
    });

    it('should throw InvalidCredentialsError when the password does not match', async () => {
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login('admin', 'wrong')).rejects.toThrow(InvalidCredentialsError);
      expect(mockedJwt.sign).not.toHaveBeenCalled();
    });

    it('should not leak whether it was the email or the password that was wrong', async () => {
      // both the "no user" and "bad password" paths surface the same message
      mockUsersRepo.findOne.mockResolvedValue(null);
      const noUser = await service.login('x', 'y').catch(e => e.message);

      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);
      const badPw = await service.login('admin', 'y').catch(e => e.message);

      expect(noUser).toBe(badPw);
      expect(noUser).toBe('Invalid email or password');
    });

    it('should throw a configuration error when JWT_SECRET is not set', async () => {
      delete process.env.JWT_SECRET;
      // Credentials are checked before the token is signed, so a valid user is needed to
      // reach the point where the missing secret surfaces.
      mockUsersRepo.findOne.mockResolvedValue(sampleUser);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.login('admin', 'admin')).rejects.toThrow('JWT_SECRET is not configured');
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
        payDay: 26,
        isOwner: false,
        canDeleteAccount: false,
        canEmailReports: false,
      });
      expect(mockUsersRepo.findOne).toHaveBeenCalledWith({ where: { user_id: 2 } });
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

      await expect(service.login('admin', 'admin')).rejects.toThrow(AccountDeactivatedError);
      await expect(service.login('admin', 'admin')).rejects.toMatchObject({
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

      await expect(service.login('admin', 'admin')).rejects.toMatchObject({
        retentionEndsAt: null,
      });
    });

    it('should report invalid credentials before it reports deactivation', async () => {
      mockUsersRepo.findOne.mockResolvedValue(deactivated);
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login('admin', 'wrong')).rejects.toThrow(InvalidCredentialsError);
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

      const result = await service.reactivate('admin', 'admin');

      expect(mockUsersRepo.update).toHaveBeenCalledWith(
        { user_id: 2 },
        { is_active: true, deletion_requested_at: null },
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

      await expect(service.reactivate('admin', 'admin')).rejects.toThrow(InvalidCredentialsError);
      expect(mockUsersRepo.update).not.toHaveBeenCalled();
    });

    it('should reject a wrong password without reactivating', async () => {
      mockUsersRepo.findOne.mockResolvedValue({ ...sampleUser, is_active: false });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.reactivate('admin', 'wrong')).rejects.toThrow(InvalidCredentialsError);
      expect(mockUsersRepo.update).not.toHaveBeenCalled();
    });
  });
});
