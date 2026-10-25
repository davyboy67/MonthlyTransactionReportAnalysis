import { DataSource } from 'typeorm';

const FAILED_ATTEMPT_WINDOW = '15 minutes';

export interface IRateLimitRepository {
  getFailedAttemptCount(ipAddress: string): Promise<number>;
  recordFailedAttempt(ipAddress: string): Promise<number>;
  deleteExpired(): Promise<number>;
}

export class RateLimitRepository implements IRateLimitRepository {
  private dataSource: DataSource;

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
  }

  async getFailedAttemptCount(ipAddress: string): Promise<number> {
    const rows: Array<{ failed_attempt_count: number }> = await this.dataSource.query(
      `SELECT failed_attempt_count
       FROM rate_limit
       WHERE ip_address = $1
         AND window_start >= NOW() - $2::interval`,
      [ipAddress, FAILED_ATTEMPT_WINDOW]
    );

    return rows[0]?.failed_attempt_count ?? 0;
  }

  async recordFailedAttempt(ipAddress: string): Promise<number> {
    const rows: Array<{ failed_attempt_count: number }> = await this.dataSource.query(
      `INSERT INTO rate_limit (ip_address, failed_attempt_count, window_start)
       VALUES ($1, 1, NOW())
       ON CONFLICT (ip_address) DO UPDATE SET
         failed_attempt_count = CASE
           WHEN rate_limit.window_start < NOW() - $2::interval THEN 1
           ELSE rate_limit.failed_attempt_count + 1
         END,
         window_start = CASE
           WHEN rate_limit.window_start < NOW() - $2::interval THEN NOW()
           ELSE rate_limit.window_start
         END
       RETURNING failed_attempt_count`,
      [ipAddress, FAILED_ATTEMPT_WINDOW]
    );

    return rows[0].failed_attempt_count;
  }

  async deleteExpired(): Promise<number> {
    const [, deletedCount]: [unknown[], number] = await this.dataSource.query(
      `DELETE FROM rate_limit WHERE window_start < NOW() - $1::interval`,
      [FAILED_ATTEMPT_WINDOW]
    );

    return deletedCount;
  }
}
