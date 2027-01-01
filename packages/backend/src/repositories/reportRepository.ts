import { DataSource, EntityManager, Repository } from 'typeorm';
import { ReportConfig, ReportSendPeriod } from '@transaction-report/shared';
import { ReportConfig as ReportConfigEntity } from '../entities/ReportConfig';
import { ReportSource } from '../entities/ReportLog';
import { Users } from '../entities/Users';

export interface ReportRecipient {
  email: string;
  firstName: string;
}

export interface IReportRepository {
  findRecipient(userId: number): Promise<ReportRecipient | null>;
  findConfig(userId: number): Promise<ReportConfig | null>;
  saveConfig(userId: number, config: ReportConfig): Promise<void>;
  findDueUserIds(sendPeriod: ReportSendPeriod, monthStart: Date): Promise<number[]>;
  claimManualSend(userId: number, reportAnalysisId: number, dailyLimit: number): Promise<number | null>;
  claimScheduledSend(userId: number, reportAnalysisId: number, monthStart: Date): Promise<number | null>;
  markSent(logId: number): Promise<void>;
}

export class ReportRepository implements IReportRepository {
  private usersRepository: Repository<Users>;
  private configRepository: Repository<ReportConfigEntity>;

  constructor(private dataSource: DataSource) {
    this.usersRepository = dataSource.getRepository(Users);
    this.configRepository = dataSource.getRepository(ReportConfigEntity);
  }

  async findRecipient(userId: number): Promise<ReportRecipient | null> {
    const user = await this.usersRepository.findOne({ where: { user_id: userId } });
    return user ? { email: user.email, firstName: user.first_name.trim() } : null;
  }

  async findConfig(userId: number): Promise<ReportConfig | null> {
    const row = await this.configRepository.findOne({ where: { user_id: userId } });
    return row ? { autoSend: row.auto_send, sendPeriod: row.send_period } : null;
  }

  async saveConfig(userId: number, config: ReportConfig): Promise<void> {
    await this.configRepository.upsert(
      { user_id: userId, auto_send: config.autoSend, send_period: config.sendPeriod },
      ['user_id']
    );
  }

  async findDueUserIds(sendPeriod: ReportSendPeriod, monthStart: Date): Promise<number[]> {
    const rows: Array<{ user_id: number }> = await this.dataSource.query(
      `SELECT rc.user_id
         FROM report_config rc
         JOIN users u ON u.user_id = rc.user_id
        WHERE rc.auto_send AND u.is_active AND rc.send_period = $1
          AND NOT EXISTS (SELECT 1 FROM report_log rl
                           WHERE rl.user_id = rc.user_id AND rl.source = $2
                             AND rl.generated_at >= $3)`,
      [sendPeriod, ReportSource.Scheduled, monthStart]
    );
    return rows.map(row => row.user_id);
  }

  claimManualSend(
    userId: number,
    reportAnalysisId: number,
    dailyLimit: number
  ): Promise<number | null> {
    // Failed sends don't use up the allowance, but a claim from the last two minutes may still be
    // mid-send, so it counts.
    return this.claim(userId, reportAnalysisId, ReportSource.Manual, async manager => {
      const [{ count }]: Array<{ count: number }> = await manager.query(
        `SELECT COUNT(*)::int AS count FROM report_log
          WHERE user_id = $1 AND source = $2 AND generated_at > NOW() - INTERVAL '1 day'
            AND (email_sent OR generated_at > NOW() - INTERVAL '2 minutes')`,
        [userId, ReportSource.Manual]
      );
      return count < dailyLimit;
    });
  }

  claimScheduledSend(
    userId: number,
    reportAnalysisId: number,
    monthStart: Date
  ): Promise<number | null> {
    return this.claim(userId, reportAnalysisId, ReportSource.Scheduled, async manager => {
      const rows: unknown[] = await manager.query(
        `SELECT 1 FROM report_log WHERE user_id = $1 AND source = $2 AND generated_at >= $3`,
        [userId, ReportSource.Scheduled, monthStart]
      );
      return rows.length === 0;
    });
  }

  async markSent(logId: number): Promise<void> {
    await this.dataSource.query(
      `UPDATE report_log SET email_sent = TRUE, email_sent_at = NOW() WHERE id = $1`,
      [logId]
    );
  }

  // Locking the user's row makes their concurrent sends take turns, so each check sees the
  // rows the others inserted.
  private claim(
    userId: number,
    reportAnalysisId: number,
    source: ReportSource,
    isAllowed: (manager: EntityManager) => Promise<boolean>
  ): Promise<number | null> {
    return this.dataSource.transaction(async manager => {
      await manager.query(`SELECT 1 FROM users WHERE user_id = $1 FOR UPDATE`, [userId]);
      if (!(await isAllowed(manager))) {
        return null;
      }
      const [{ id }]: Array<{ id: number }> = await manager.query(
        `INSERT INTO report_log (user_id, report_analysis_id, source, email_sent)
         VALUES ($1, $2, $3, FALSE) RETURNING id`,
        [userId, reportAnalysisId, source]
      );
      return id;
    });
  }
}
