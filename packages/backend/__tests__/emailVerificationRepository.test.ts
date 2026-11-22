import { DataSource } from 'typeorm';
import { EmailVerificationRepository } from '../src/repositories/emailVerificationRepository';

describe('EmailVerificationRepository', () => {
  let query: jest.Mock;
  let repository: EmailVerificationRepository;

  beforeEach(() => {
    query = jest.fn();
    repository = new EmailVerificationRepository({ query } as unknown as DataSource);
  });

  describe('claimAndApplyEmail', () => {
    it('should claim, apply and expire in one statement that selects the user id', async () => {
      query.mockResolvedValue([{ user_id: 7 }]);

      await expect(repository.claimAndApplyEmail('hash')).resolves.toBe(7);

      expect(query).toHaveBeenCalledTimes(1);
      const [sql, params] = query.mock.calls[0];
      expect(sql).toContain('UPDATE users SET email = claimed.email, email_verified_at = NOW()');
      expect(sql.trim()).toMatch(/SELECT user_id FROM updated$/);
      expect(params).toEqual(['hash']);
    });

    it('should return null when the link could not be claimed', async () => {
      query.mockResolvedValue([]);

      await expect(repository.claimAndApplyEmail('hash')).resolves.toBeNull();
    });
  });
});
