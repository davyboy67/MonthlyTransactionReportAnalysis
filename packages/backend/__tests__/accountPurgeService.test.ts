import { DataSource } from 'typeorm';
import { AccountPurgeService } from '../src/services/AccountPurgeService';
import { DELETION_RETENTION_DAYS } from '@transaction-report/shared';

describe('AccountPurgeService', () => {
  let query: jest.Mock;
  let runnerQuery: jest.Mock;
  let runner: {
    connect: jest.Mock;
    startTransaction: jest.Mock;
    commitTransaction: jest.Mock;
    rollbackTransaction: jest.Mock;
    release: jest.Mock;
    query: jest.Mock;
  };
  let service: AccountPurgeService;

  const tableOf = (sql: string) => /DELETE FROM "?(\w+)"?/.exec(sql)?.[1];
  const deletedTables = () =>
    runnerQuery.mock.calls.map(([sql]) => tableOf(sql)).filter(Boolean);

  beforeEach(() => {
    query = jest.fn().mockResolvedValue([]);
    const lockedGuardRow = [{ user_id: 7 }];
    runnerQuery = jest.fn().mockResolvedValue(lockedGuardRow);
    runner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      query: runnerQuery,
    };
    service = new AccountPurgeService({
      query,
      createQueryRunner: () => runner,
    } as unknown as DataSource);
  });

  it('should select only accounts past the retention window', async () => {
    await service.purgeExpiredAccounts();

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('deletion_requested_at < NOW() - make_interval(days => $1)');
    expect(params).toEqual([DELETION_RETENTION_DAYS]);
  });

  it('should do nothing when no account has expired', async () => {
    const purgedUserIds = await service.purgeExpiredAccounts();

    expect(purgedUserIds).toEqual([]);
    expect(runner.connect).not.toHaveBeenCalled();
  });

  it('should delete report_log by user, so rows whose report is already gone go too', async () => {
    query.mockResolvedValue([{ user_id: 7, email: 'gone@example.com' }]);

    await service.purgeExpiredAccounts();

    const reportLogCall = runnerQuery.mock.calls.find(([sql]) => tableOf(sql) === 'report_log');
    expect(reportLogCall).toEqual([`DELETE FROM report_log WHERE user_id = $1`, [7]]);
  });

  it('should delete every owned table in dependency order and commit once', async () => {
    query.mockResolvedValue([{ user_id: 7, email: 'gone@example.com' }]);

    const purgedUserIds = await service.purgeExpiredAccounts();

    expect(deletedTables()).toEqual([
      'report_log',
      'transaction',
      'reportanalysis',
      'budget_category',
      'budget',
      'user_pay_day',
      'user_invites',
      'report_config',
      'users',
    ]);
    expect(runner.commitTransaction).toHaveBeenCalledTimes(1);
    expect(purgedUserIds).toEqual([7]);
  });

  it('should scope the invite delete to the account and its email', async () => {
    query.mockResolvedValue([{ user_id: 7, email: 'gone@example.com' }]);

    await service.purgeExpiredAccounts();

    const inviteCall = runnerQuery.mock.calls.find(([sql]) => tableOf(sql) === 'user_invites');
    expect(inviteCall?.[1]).toEqual([7, 'gone@example.com']);
  });

  it('should skip an account whose deletion is no longer pending', async () => {
    query.mockResolvedValue([{ user_id: 9, email: 'back@example.com' }]);
    runnerQuery.mockResolvedValueOnce([]);

    const purgedUserIds = await service.purgeExpiredAccounts();

    expect(purgedUserIds).toEqual([]);
    expect(deletedTables()).toEqual([]);
    expect(runner.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(runner.commitTransaction).not.toHaveBeenCalled();
    expect(runner.release).toHaveBeenCalledTimes(1);
  });

  it('should take the guard row lock before deleting anything', async () => {
    query.mockResolvedValue([{ user_id: 7, email: 'gone@example.com' }]);

    await service.purgeExpiredAccounts();

    expect(runnerQuery.mock.calls[0][0]).toContain('FOR UPDATE');
  });

  it('should roll back and keep going when one account fails', async () => {
    query.mockResolvedValue([
      { user_id: 7, email: 'a@example.com' },
      { user_id: 8, email: 'b@example.com' },
    ]);
    runnerQuery.mockRejectedValueOnce(new Error('constraint violation'));

    const purgedUserIds = await service.purgeExpiredAccounts();

    expect(runner.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(runner.release).toHaveBeenCalledTimes(2);
    expect(purgedUserIds).toEqual([8]);
  });
});
