import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  PasswordResetService,
  RESET_COOLDOWN_MINUTES,
  RESET_TTL_MINUTES,
  ResetLinkNotFoundError,
  ResetLinkUnusableError,
} from '../src/services/PasswordResetService';
import { DEMO_USER_ID } from '../src/services/AuthService';
import { sendPasswordResetEmail } from '../src/services/EmailService';
import type { IPasswordResetRepository } from '../src/repositories/passwordResetRepository';

jest.mock('../src/services/EmailService', () => ({ sendPasswordResetEmail: jest.fn() }));

const USER = { userId: 7, firstName: 'Sam' };
const RESET_ID = 31;
const APP_URL = 'http://localhost:5173/';

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function linkToken(): string {
  const link = jest.mocked(sendPasswordResetEmail).mock.calls[0][2];
  return new URL(link).searchParams.get('reset')!;
}

describe('PasswordResetService', () => {
  const ORIGINAL_APP_URL = process.env.APP_URL;
  let resetRepo: jest.Mocked<IPasswordResetRepository>;
  let service: PasswordResetService;

  const usableReset = {
    firstName: 'Sam',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    usedAt: null,
  };

  beforeEach(() => {
    process.env.APP_URL = APP_URL;
    resetRepo = {
      findUserForReset: jest.fn().mockResolvedValue(USER),
      claimLink: jest.fn().mockResolvedValue(RESET_ID),
      releaseLink: jest.fn().mockResolvedValue(undefined),
      expireOlderLinks: jest.fn().mockResolvedValue(undefined),
      findByTokenHash: jest.fn().mockResolvedValue(usableReset),
      claimAndSetPassword: jest.fn().mockResolvedValue(USER.userId),
    };
    service = new PasswordResetService(resetRepo);
    jest.mocked(sendPasswordResetEmail).mockReset().mockResolvedValue(undefined);
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env.APP_URL = ORIGINAL_APP_URL;
  });

  describe('requestReset', () => {
    it('should store only the hash of the token it emails, as an APP_URL link', async () => {
      const before = Date.now();

      await service.requestReset('  Sam@Example.COM ');

      expect(resetRepo.findUserForReset).toHaveBeenCalledWith('sam@example.com');
      const [newReset, cooldown] = resetRepo.claimLink.mock.calls[0];
      expect(cooldown).toBe(RESET_COOLDOWN_MINUTES);
      expect(newReset.userId).toBe(USER.userId);
      expect(newReset.expiresAt.getTime()).toBeGreaterThanOrEqual(
        before + RESET_TTL_MINUTES * 60 * 1000
      );

      const [to, firstName, link] = jest.mocked(sendPasswordResetEmail).mock.calls[0];
      expect(to).toBe('sam@example.com');
      expect(firstName).toBe('Sam');
      expect(link.startsWith(`${APP_URL}?reset=`)).toBe(true);
      expect(newReset.tokenHash).toBe(sha256(linkToken()));
      expect(newReset.tokenHash).not.toBe(linkToken());
    });

    it('should expire older links only once the email has gone', async () => {
      await service.requestReset('sam@example.com');

      expect(resetRepo.expireOlderLinks).toHaveBeenCalledWith(USER.userId, RESET_ID);
    });

    it('should still succeed when expiring older links fails after the email has gone', async () => {
      resetRepo.expireOlderLinks.mockRejectedValue(new Error('connection lost'));

      await expect(service.requestReset('sam@example.com')).resolves.toBeUndefined();

      expect(sendPasswordResetEmail).toHaveBeenCalled();
    });

    it('should send nothing when no account has that email', async () => {
      resetRepo.findUserForReset.mockResolvedValue(null);

      await service.requestReset('nobody@example.com');

      expect(resetRepo.claimLink).not.toHaveBeenCalled();
      expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('should send nothing for the demo account', async () => {
      resetRepo.findUserForReset.mockResolvedValue({ userId: DEMO_USER_ID, firstName: 'Demo' });

      await service.requestReset('demo@example.com');

      expect(resetRepo.claimLink).not.toHaveBeenCalled();
      expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('should send nothing while a recent link is within the cooldown', async () => {
      resetRepo.claimLink.mockResolvedValue(null);

      await service.requestReset('sam@example.com');

      expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('should swallow a send failure and release the link so the user can retry', async () => {
      jest.mocked(sendPasswordResetEmail).mockRejectedValue({
        name: 'AccessDeniedException',
        $fault: 'client',
        $metadata: { httpStatusCode: 403 },
      });

      await expect(service.requestReset('sam@example.com')).resolves.toBeUndefined();

      expect(resetRepo.releaseLink).toHaveBeenCalledWith(RESET_ID);
      expect(resetRepo.expireOlderLinks).not.toHaveBeenCalled();
    });

    it('should throw before any lookup when APP_URL is not configured', async () => {
      delete process.env.APP_URL;

      await expect(service.requestReset('sam@example.com')).rejects.toThrow('APP_URL');

      expect(resetRepo.findUserForReset).not.toHaveBeenCalled();
    });
  });

  describe('validateReset', () => {
    it("should return the user's first name for a usable link", async () => {
      await expect(service.validateReset('token')).resolves.toEqual({ firstName: 'Sam' });

      expect(resetRepo.findByTokenHash).toHaveBeenCalledWith(sha256('token'));
    });

    it('should throw ResetLinkNotFoundError for an unknown link', async () => {
      resetRepo.findByTokenHash.mockResolvedValue(null);

      await expect(service.validateReset('token')).rejects.toBeInstanceOf(ResetLinkNotFoundError);
    });

    it('should say a used link has already been used', async () => {
      resetRepo.findByTokenHash.mockResolvedValue({ ...usableReset, usedAt: new Date() });

      await expect(service.validateReset('token')).rejects.toThrow(
        new ResetLinkUnusableError('This reset link has already been used')
      );
    });

    it('should say an expired link has expired', async () => {
      resetRepo.findByTokenHash.mockResolvedValue({ ...usableReset, expiresAt: new Date(0) });

      await expect(service.validateReset('token')).rejects.toThrow(
        new ResetLinkUnusableError('This reset link has expired')
      );
    });
  });

  describe('resetPassword', () => {
    it('should claim the link with a bcrypt hash of the new password', async () => {
      const before = Date.now();

      await service.resetPassword('token', 'NewPassw0rd');

      const [tokenHash, passwordHash, changedAt] = resetRepo.claimAndSetPassword.mock.calls[0];
      expect(tokenHash).toBe(sha256('token'));
      expect(await bcrypt.compare('NewPassw0rd', passwordHash)).toBe(true);
      expect(changedAt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it.each([
      ['an unknown', null, ResetLinkNotFoundError],
      ['a used', { ...usableReset, usedAt: new Date() }, ResetLinkUnusableError],
      ['an expired', { ...usableReset, expiresAt: new Date(0) }, ResetLinkUnusableError],
    ])('should reject %s link without hashing or claiming', async (_label, reset, error) => {
      resetRepo.findByTokenHash.mockResolvedValue(reset);
      const hashSpy = jest.spyOn(bcrypt, 'hash');

      await expect(service.resetPassword('token', 'NewPassw0rd')).rejects.toBeInstanceOf(error);

      expect(hashSpy).not.toHaveBeenCalled();
      expect(resetRepo.claimAndSetPassword).not.toHaveBeenCalled();
    });

    it('should report a link used while the password was hashing', async () => {
      resetRepo.findByTokenHash
        .mockResolvedValueOnce(usableReset)
        .mockResolvedValueOnce({ ...usableReset, usedAt: new Date() });
      resetRepo.claimAndSetPassword.mockResolvedValue(null);

      await expect(service.resetPassword('token', 'NewPassw0rd')).rejects.toThrow(
        'This reset link has already been used'
      );
    });

    it("should trust the database's verdict when the link still looks usable here", async () => {
      resetRepo.claimAndSetPassword.mockResolvedValue(null);

      await expect(service.resetPassword('token', 'NewPassw0rd')).rejects.toBeInstanceOf(
        ResetLinkUnusableError
      );
    });
  });
});
