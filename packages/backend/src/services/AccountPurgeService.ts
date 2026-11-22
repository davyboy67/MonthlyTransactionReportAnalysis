import { DataSource } from 'typeorm';
import { DELETION_RETENTION_DAYS, UNVERIFIED_ACCOUNT_DAYS } from '@transaction-report/shared';
import { UNDELETABLE_USER_IDS } from './AuthService';

// Explicit order rather than cascades, whose rules for reportanalysis and transaction are not
// in this repo. user_pay_day, report_config and report_log are NO ACTION and would otherwise
// block deleting the user.
function deleteStatements(userId: number): Array<[string, unknown[]]> {
  return [
    [`DELETE FROM report_log WHERE user_id = $1`, [userId]],
    [`DELETE FROM "transaction" WHERE user_id = $1`, [userId]],
    [`DELETE FROM reportanalysis WHERE user_id = $1`, [userId]],
    [
      `DELETE FROM budget_category WHERE budget_id IN (SELECT budget_id FROM budget WHERE user_id = $1)`,
      [userId],
    ],
    [`DELETE FROM budget WHERE user_id = $1`, [userId]],
    [`DELETE FROM user_pay_day WHERE user_id = $1`, [userId]],
    [`DELETE FROM report_config WHERE user_id = $1`, [userId]],
    [`DELETE FROM email_verifications WHERE user_id = $1`, [userId]],
    [`DELETE FROM users WHERE user_id = $1`, [userId]],
  ];
}

// Accounts past their deletion window, and signups whose email was never confirmed, which frees
// a mistyped or squatted address.
const PURGE_DUE = `user_id <> ALL($1)
  AND (deletion_requested_at < NOW() - make_interval(days => $2)
       OR (email_verified_at IS NULL AND created_at < NOW() - make_interval(days => $3)))`;

const PURGE_DUE_PARAMS = [UNDELETABLE_USER_IDS, DELETION_RETENTION_DAYS, UNVERIFIED_ACCOUNT_DAYS];

export class AccountPurgeService {
  constructor(private readonly dataSource: DataSource) {}

  async purgeExpiredAccounts(): Promise<number[]> {
    const expiredAccounts: Array<{ user_id: number }> = await this.dataSource.query(
      `SELECT user_id FROM users WHERE ${PURGE_DUE}`,
      PURGE_DUE_PARAMS,
    );

    const purgedUserIds: number[] = [];
    for (const { user_id } of expiredAccounts) {
      const runner = this.dataSource.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        // Re-checked under a row lock so a reactivation or confirmation since the SELECT above wins.
        const stillExpired = await runner.query(
          `SELECT user_id FROM users WHERE ${PURGE_DUE} AND user_id = $4 FOR UPDATE`,
          [...PURGE_DUE_PARAMS, user_id],
        );

        if (stillExpired.length === 0) {
          await runner.rollbackTransaction();
          console.log(`[AccountPurgeService] Skipped user ${user_id}: no longer due for purging`);
          continue;
        }

        for (const [sql, params] of deleteStatements(user_id)) {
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
