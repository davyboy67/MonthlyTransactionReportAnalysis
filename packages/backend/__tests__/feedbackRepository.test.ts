import { DataSource } from 'typeorm';
import { FeedbackRepository } from '../src/repositories/feedbackRepository';

describe('FeedbackRepository', () => {
  let query: jest.Mock;
  let transactionQuery: jest.Mock;
  let findOne: jest.Mock;
  let repository: FeedbackRepository;

  beforeEach(() => {
    query = jest.fn().mockResolvedValue([]);
    transactionQuery = jest.fn();
    findOne = jest.fn();
    repository = new FeedbackRepository({
      query,
      getRepository: () => ({ findOne }),
      transaction: (work: (manager: unknown) => Promise<unknown>) =>
        work({ query: transactionQuery }),
    } as unknown as DataSource);
  });

  describe('findSender', () => {
    it("should join the user's trimmed names and return their email", async () => {
      findOne.mockResolvedValue({ first_name: 'Sam  ', last_name: ' Smith', email: 'sam@example.com' });

      await expect(repository.findSender(7)).resolves.toEqual({
        name: 'Sam Smith',
        email: 'sam@example.com',
      });
      expect(findOne).toHaveBeenCalledWith({ where: { user_id: 7 } });
    });

    it('should return null when the user does not exist', async () => {
      findOne.mockResolvedValue(null);

      await expect(repository.findSender(7)).resolves.toBeNull();
    });
  });

  describe('claimSend', () => {
    it("should lock the user's row, count the last day, then insert a row", async () => {
      transactionQuery
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ count: 4 }])
        .mockResolvedValueOnce([{ id: 21 }]);

      await expect(repository.claimSend(7, 5)).resolves.toBe(21);

      const [lock, count, insert] = transactionQuery.mock.calls;
      expect(lock).toEqual([expect.stringContaining('FOR UPDATE'), [7]]);
      expect(count[0]).toContain("INTERVAL '1 day'");
      expect(count[1]).toEqual([7]);
      expect(insert).toEqual([expect.stringContaining('INSERT INTO feedback_log'), [7]]);
    });

    it('should insert nothing once the daily limit is reached', async () => {
      transactionQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 5 }]);

      await expect(repository.claimSend(7, 5)).resolves.toBeNull();
      expect(transactionQuery).toHaveBeenCalledTimes(2);
    });
  });

  it('should delete a released claim', async () => {
    await repository.releaseClaim(21);

    expect(query).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM feedback_log'), [21]);
  });
});
