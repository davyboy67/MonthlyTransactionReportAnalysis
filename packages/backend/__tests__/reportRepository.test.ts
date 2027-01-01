import { DataSource } from 'typeorm';
import { ReportSendPeriod } from '@transaction-report/shared';
import { ReportRepository } from '../src/repositories/reportRepository';
import { ReportSource } from '../src/entities/ReportLog';

describe('ReportRepository', () => {
  let query: jest.Mock;
  let transactionQuery: jest.Mock;
  let findOne: jest.Mock;
  let upsert: jest.Mock;
  let repository: ReportRepository;

  const MONTH_START = new Date('2026-10-01T00:00:00Z');

  beforeEach(() => {
    query = jest.fn().mockResolvedValue([]);
    transactionQuery = jest.fn();
    findOne = jest.fn();
    upsert = jest.fn().mockResolvedValue(undefined);
    repository = new ReportRepository({
      query,
      getRepository: () => ({ findOne, upsert }),
      transaction: (work: (manager: unknown) => Promise<unknown>) =>
        work({ query: transactionQuery }),
    } as unknown as DataSource);
  });

  describe('findRecipient', () => {
    it('should trim whitespace stored around the first name', async () => {
      findOne.mockResolvedValue({ email: 'sam@example.com', first_name: 'Sam\t' });

      await expect(repository.findRecipient(7)).resolves.toEqual({
        email: 'sam@example.com',
        firstName: 'Sam',
      });
    });
  });

  describe('claimManualSend', () => {
    it("should lock the user's row, count, then insert an unsent manual row", async () => {
      transactionQuery
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ count: 4 }])
        .mockResolvedValueOnce([{ id: 41 }]);

      await expect(repository.claimManualSend(7, 31, 5)).resolves.toBe(41);

      const [lock, count, insert] = transactionQuery.mock.calls;
      expect(lock).toEqual([expect.stringContaining('FOR UPDATE'), [7]]);
      expect(count[0]).toContain("email_sent OR generated_at > NOW() - INTERVAL '2 minutes'");
      expect(count[1]).toEqual([7, ReportSource.Manual]);
      expect(insert).toEqual([
        expect.stringContaining('INSERT INTO report_log'),
        [7, 31, ReportSource.Manual],
      ]);
      expect(insert[0]).toContain('FALSE');
    });

    it('should insert nothing once the daily limit is reached', async () => {
      transactionQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 5 }]);

      await expect(repository.claimManualSend(7, 31, 5)).resolves.toBeNull();

      expect(transactionQuery).toHaveBeenCalledTimes(2);
    });
  });

  describe('claimScheduledSend', () => {
    it('should lock the user row and insert a scheduled row when this month has none', async () => {
      transactionQuery
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 42 }]);

      await expect(repository.claimScheduledSend(7, 31, MONTH_START)).resolves.toBe(42);

      const [lock, check, insert] = transactionQuery.mock.calls;
      expect(lock).toEqual([expect.stringContaining('FOR UPDATE'), [7]]);
      expect(check[1]).toEqual([7, ReportSource.Scheduled, MONTH_START]);
      expect(insert[1]).toEqual([7, 31, ReportSource.Scheduled]);
    });

    it('should insert nothing when this month already has a scheduled row', async () => {
      transactionQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([{ exists: 1 }]);

      await expect(repository.claimScheduledSend(7, 31, MONTH_START)).resolves.toBeNull();

      expect(transactionQuery).toHaveBeenCalledTimes(2);
    });
  });

  it('should find due users who are active, on this period and not yet sent this month', async () => {
    query.mockResolvedValue([{ user_id: 7 }, { user_id: 9 }]);

    await expect(
      repository.findDueUserIds(ReportSendPeriod.EndOfMonth, MONTH_START)
    ).resolves.toEqual([7, 9]);

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('u.is_active');
    expect(params).toEqual([ReportSendPeriod.EndOfMonth, ReportSource.Scheduled, MONTH_START]);
  });

  it('should mark a claimed row sent by its id', async () => {
    await repository.markSent(41);

    expect(query).toHaveBeenCalledWith(expect.stringContaining('email_sent = TRUE'), [41]);
  });

  it("should upsert the config on the user's id", async () => {
    await repository.saveConfig(7, { autoSend: true, sendPeriod: ReportSendPeriod.EndOfMonth });

    expect(upsert).toHaveBeenCalledWith(
      { user_id: 7, auto_send: true, send_period: ReportSendPeriod.EndOfMonth },
      ['user_id']
    );
  });

  it('should map the stored config row', async () => {
    findOne.mockResolvedValue({ user_id: 7, auto_send: true, send_period: 2 });

    await expect(repository.findConfig(7)).resolves.toEqual({
      autoSend: true,
      sendPeriod: ReportSendPeriod.EndOfMonth,
    });
  });
});
