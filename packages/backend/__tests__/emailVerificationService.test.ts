import { createHash } from 'node:crypto';
import {
  EmailAlreadyVerifiedError,
  EmailVerificationService,
  VERIFY_COOLDOWN_MINUTES,
  VERIFY_TTL_HOURS,
  VerificationCooldownError,
  VerificationEmailNotSentError,
  VerificationLinkNotFoundError,
  VerificationLinkUnusableError,
} from '../src/services/EmailVerificationService';
import {
  DEMO_USER_ID,
  EmailAlreadyRegisteredError,
  EmailChangeNotAllowedError,
} from '../src/services/AuthService';
import {
  sendEmailChangeNoticeEmail,
  sendEmailVerificationEmail,
} from '../src/services/EmailService';
import type { IEmailVerificationRepository } from '../src/repositories/emailVerificationRepository';

jest.mock('../src/services/EmailService', () => ({
  sendEmailVerificationEmail: jest.fn(),
  sendEmailChangeNoticeEmail: jest.fn(),
}));

const VERIFICATION_ID = 31;
const APP_URL = 'http://localhost:5173/';

const VERIFIED_USER = {
  userId: 7,
  firstName: 'Sam',
  email: 'sam@example.com',
  emailVerified: true,
};

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function linkToken(): string {
  const link = jest.mocked(sendEmailVerificationEmail).mock.calls[0][2];
  return new URL(link).searchParams.get('verify')!;
}

describe('EmailVerificationService', () => {
  const ORIGINAL_APP_URL = process.env.APP_URL;
  let verificationRepo: jest.Mocked<IEmailVerificationRepository>;
  let service: EmailVerificationService;

  const usableLink = {
    firstName: 'Sam',
    email: 'sam@example.com',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    usedAt: null,
  };

  beforeEach(() => {
    process.env.APP_URL = APP_URL;
    verificationRepo = {
      findUser: jest.fn().mockResolvedValue(VERIFIED_USER),
      findOutstandingEmail: jest.fn().mockResolvedValue(null),
      claimLink: jest.fn().mockResolvedValue(VERIFICATION_ID),
      releaseLink: jest.fn().mockResolvedValue(undefined),
      expireOlderLinks: jest.fn().mockResolvedValue(undefined),
      findByTokenHash: jest.fn().mockResolvedValue(usableLink),
      claimAndApplyEmail: jest.fn().mockResolvedValue(VERIFIED_USER.userId),
    };
    service = new EmailVerificationService(verificationRepo);
    jest.mocked(sendEmailVerificationEmail).mockReset().mockResolvedValue(undefined);
    jest.mocked(sendEmailChangeNoticeEmail).mockReset().mockResolvedValue(undefined);
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env.APP_URL = ORIGINAL_APP_URL;
  });

  describe('sendLink', () => {
    it('should store only the hash of the token it emails, as an APP_URL link', async () => {
      const before = Date.now();

      await service.sendLink({ userId: 7, firstName: 'Sam' }, 'sam@example.com');

      const [newLink, cooldown] = verificationRepo.claimLink.mock.calls[0];
      expect(cooldown).toBe(VERIFY_COOLDOWN_MINUTES);
      expect(newLink.userId).toBe(7);
      expect(newLink.email).toBe('sam@example.com');
      expect(newLink.expiresAt.getTime()).toBeGreaterThanOrEqual(
        before + VERIFY_TTL_HOURS * 60 * 60 * 1000
      );

      const [to, firstName, link] = jest.mocked(sendEmailVerificationEmail).mock.calls[0];
      expect(to).toBe('sam@example.com');
      expect(firstName).toBe('Sam');
      expect(link.startsWith(`${APP_URL}?verify=`)).toBe(true);
      expect(newLink.tokenHash).toBe(sha256(linkToken()));
      expect(newLink.tokenHash).not.toBe(linkToken());
    });

    it('should expire older links only once the email has gone', async () => {
      await service.sendLink({ userId: 7, firstName: 'Sam' }, 'sam@example.com');

      expect(verificationRepo.expireOlderLinks).toHaveBeenCalledWith(7, VERIFICATION_ID);
    });

    it('should refuse while a recent link is within the cooldown', async () => {
      verificationRepo.claimLink.mockResolvedValue(null);

      await expect(
        service.sendLink({ userId: 7, firstName: 'Sam' }, 'sam@example.com')
      ).rejects.toBeInstanceOf(VerificationCooldownError);

      expect(sendEmailVerificationEmail).not.toHaveBeenCalled();
    });

    it('should release the link when the send fails, so the user can retry at once', async () => {
      jest.mocked(sendEmailVerificationEmail).mockRejectedValue({ name: 'AccessDeniedException' });

      await expect(
        service.sendLink({ userId: 7, firstName: 'Sam' }, 'sam@example.com')
      ).rejects.toBeInstanceOf(VerificationEmailNotSentError);

      expect(verificationRepo.releaseLink).toHaveBeenCalledWith(VERIFICATION_ID);
      expect(verificationRepo.expireOlderLinks).not.toHaveBeenCalled();
    });

    it('should throw before claiming a link when APP_URL is not configured', async () => {
      delete process.env.APP_URL;

      await expect(
        service.sendLink({ userId: 7, firstName: 'Sam' }, 'sam@example.com')
      ).rejects.toThrow('APP_URL');

      expect(verificationRepo.claimLink).not.toHaveBeenCalled();
    });
  });

  describe('resend', () => {
    it("should send a new link to an unverified account's own address", async () => {
      verificationRepo.findUser.mockResolvedValue({ ...VERIFIED_USER, emailVerified: false });

      await expect(service.resend(7)).resolves.toEqual({ sentTo: 'sam@example.com' });

      expect(jest.mocked(sendEmailVerificationEmail).mock.calls[0][0]).toBe('sam@example.com');
    });

    it('should send it to the address waiting to be confirmed when there is one', async () => {
      verificationRepo.findOutstandingEmail.mockResolvedValue('new@example.com');

      await expect(service.resend(7)).resolves.toEqual({ sentTo: 'new@example.com' });
    });

    it('should refuse when the email is already confirmed and nothing is pending', async () => {
      await expect(service.resend(7)).rejects.toBeInstanceOf(EmailAlreadyVerifiedError);

      expect(verificationRepo.claimLink).not.toHaveBeenCalled();
    });

    it('should refuse the demo account', async () => {
      await expect(service.resend(DEMO_USER_ID)).rejects.toBeInstanceOf(
        EmailChangeNotAllowedError
      );

      expect(verificationRepo.findUser).not.toHaveBeenCalled();
    });
  });

  describe('sendEmailChangeLink', () => {
    it('should send the link to the new address and the notice to the old one', async () => {
      await service.sendEmailChangeLink(VERIFIED_USER, 'new@example.com');

      expect(jest.mocked(sendEmailVerificationEmail).mock.calls[0][0]).toBe('new@example.com');
      expect(sendEmailChangeNoticeEmail).toHaveBeenCalledWith(
        'sam@example.com',
        'Sam',
        'new@example.com'
      );
    });

    it('should skip the old-address notice while the account is still unverified', async () => {
      await service.sendEmailChangeLink({ ...VERIFIED_USER, emailVerified: false }, 'new@example.com');

      expect(sendEmailVerificationEmail).toHaveBeenCalled();
      expect(sendEmailChangeNoticeEmail).not.toHaveBeenCalled();
    });

    it('should still succeed when the old-address notice fails', async () => {
      jest.mocked(sendEmailChangeNoticeEmail).mockRejectedValue(new Error('SES down'));

      await expect(
        service.sendEmailChangeLink(VERIFIED_USER, 'new@example.com')
      ).resolves.toBeUndefined();
    });

    it('should not send the old-address notice when the link could not be sent', async () => {
      jest.mocked(sendEmailVerificationEmail).mockRejectedValue(new Error('SES down'));

      await expect(
        service.sendEmailChangeLink(VERIFIED_USER, 'new@example.com')
      ).rejects.toBeInstanceOf(VerificationEmailNotSentError);

      expect(sendEmailChangeNoticeEmail).not.toHaveBeenCalled();
    });
  });

  describe('validateLink', () => {
    it('should return the first name and the address being confirmed', async () => {
      await expect(service.validateLink('token')).resolves.toEqual({
        firstName: 'Sam',
        email: 'sam@example.com',
      });

      expect(verificationRepo.findByTokenHash).toHaveBeenCalledWith(sha256('token'));
      expect(verificationRepo.claimAndApplyEmail).not.toHaveBeenCalled();
    });

    it.each([
      ['an unknown', null, VerificationLinkNotFoundError],
      ['a used', { ...usableLink, usedAt: new Date() }, VerificationLinkUnusableError],
      ['an expired', { ...usableLink, expiresAt: new Date(0) }, VerificationLinkUnusableError],
    ])('should reject %s link', async (_label, link, error) => {
      verificationRepo.findByTokenHash.mockResolvedValue(link);

      await expect(service.validateLink('token')).rejects.toBeInstanceOf(error);
    });
  });

  describe('confirm', () => {
    it('should claim the link by its hash', async () => {
      await service.confirm('token');

      expect(verificationRepo.claimAndApplyEmail).toHaveBeenCalledWith(sha256('token'));
    });

    it.each([
      ['an unknown', null, VerificationLinkNotFoundError],
      ['a used', { ...usableLink, usedAt: new Date() }, VerificationLinkUnusableError],
      ['an expired', { ...usableLink, expiresAt: new Date(0) }, VerificationLinkUnusableError],
    ])('should reject %s link without claiming it', async (_label, link, error) => {
      verificationRepo.findByTokenHash.mockResolvedValue(link);

      await expect(service.confirm('token')).rejects.toBeInstanceOf(error);

      expect(verificationRepo.claimAndApplyEmail).not.toHaveBeenCalled();
    });

    it('should report an address another account took after the link was sent', async () => {
      verificationRepo.claimAndApplyEmail.mockRejectedValue({ driverError: { code: '23505' } });

      await expect(service.confirm('token')).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
    });

    it('should rethrow any other database error', async () => {
      verificationRepo.claimAndApplyEmail.mockRejectedValue(new Error('connection lost'));

      await expect(service.confirm('token')).rejects.toThrow('connection lost');
    });

    it('should report a link used between the check and the claim', async () => {
      verificationRepo.findByTokenHash
        .mockResolvedValueOnce(usableLink)
        .mockResolvedValueOnce({ ...usableLink, usedAt: new Date() });
      verificationRepo.claimAndApplyEmail.mockResolvedValue(null);

      await expect(service.confirm('token')).rejects.toThrow(
        'This confirmation link has already been used'
      );
    });

    it("should trust the database's verdict when the link still looks usable here", async () => {
      verificationRepo.claimAndApplyEmail.mockResolvedValue(null);

      await expect(service.confirm('token')).rejects.toBeInstanceOf(
        VerificationLinkUnusableError
      );
    });
  });
});
