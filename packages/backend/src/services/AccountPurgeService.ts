import { DataSource } from 'typeorm';
import { DELETION_RETENTION_DAYS } from '@transaction-report/shared';

// Explicit order rather than cascades, whose rules for reportanalysis and transaction are not
// in this repo. report_log must go before reportanalysis: its FK is ON DELETE SET NULL, so the
// reverse order would orphan the report PDFs instead of erasing them. user_pay_day and
// user_invites are NO ACTION and would otherwise block deleting the user.
function deleteStatements(userId: number, email: string): Array<[string, unknown[]]> {
  return [
    [
      `DELETE FROM report_log WHERE report_analysis_id IN (SELECT id FROM reportanalysis WHERE user_id = $1)`,
      [userId],
    ],
    [`DELETE FROM "transaction" WHERE user_id = $1`, [userId]],
    [`DELETE FROM reportanalysis WHERE user_id = $1`, [userId]],
    [
      `DELETE FROM budget_category WHERE budget_id IN (SELECT budget_id FROM budget WHERE user_id = $1)`,
      [userId],
    ],
    [`DELETE FROM budget WHERE user_id = $1`, [userId]],
    [`DELETE FROM user_pay_day WHERE user_id = $1`, [userId]],
    [`DELETE FROM user_invites WHERE created_by = $1 OR email = $2`, [userId, email]],
    [`DELETE FROM users WHERE user_id = $1`, [userId]],
  ];
}

export class AccountPurgeService {
  constructor(private readonly dataSource: DataSource) {}

  async purgeExpiredAccounts(): Promise<number[]> {
    const expiredAccounts: Array<{ user_id: number; email: string }> = await this.dataSource.query(
      `SELECT user_id, email FROM users
        WHERE deletion_requested_at < NOW() - make_interval(days => $1)`,
      [DELETION_RETENTION_DAYS],
    );

    const purgedUserIds: number[] = [];
    for (const { user_id, email } of expiredAccounts) {
      const runner = this.dataSource.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        // Re-checked under a row lock so a reactivation since the SELECT above wins.
        const stillExpired = await runner.query(
          `SELECT user_id FROM users
            WHERE user_id = $1 AND deletion_requested_at < NOW() - make_interval(days => $2)
              FOR UPDATE`,
          [user_id, DELETION_RETENTION_DAYS],
        );

        if (stillExpired.length === 0) {
          await runner.rollbackTransaction();
          console.log(`[AccountPurgeService] Skipped user ${user_id}: deletion no longer pending`);
          continue;
        }

        for (const [sql, params] of deleteStatements(user_id, email)) {
          await runner.query(sql, params);
        }
        await runner.commitTransaction();
        purgedUserIds.push(user_id);
        console.log(`[AccountPurgeService] Purged user ${user_id}`);
      } catch (error) {
        await runner.rollbackTransaction();
        console.error(`[AccountPurgeService] Failed to purge user ${user_id}:`, error);
      } finally {
        await runner.release();
      }
    }

    return purgedUserIds;
  }
}
