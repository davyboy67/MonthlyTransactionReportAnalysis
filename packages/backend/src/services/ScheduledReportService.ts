import { DataSource } from 'typeorm';
import { ReportConfig, ReportNotFoundError, ReportSendPeriod } from '@transaction-report/shared';
import { IReportRepository, ReportRepository } from '../repositories/reportRepository';
import { DashboardRepository } from '../repositories/dashboardRepository';
import { BudgetRepository } from '../repositories/budgetRepository';
import { ReportEmailService } from './ReportEmailService';

const DEFAULT_REPORT_CONFIG: ReportConfig = {
  autoSend: false,
  sendPeriod: ReportSendPeriod.StartOfMonth,
};

export interface ScheduledReportResult {
  sent: number[];
  skipped: number[];
  failed: number[];
}

export class ScheduledReportService {
  constructor(
    private reportRepo: IReportRepository,
    private reportEmailService: ReportEmailService
  ) {}

  async getConfig(userId: number): Promise<ReportConfig> {
    return (await this.reportRepo.findConfig(userId)) ?? DEFAULT_REPORT_CONFIG;
  }

  async saveConfig(userId: number, config: ReportConfig): Promise<ReportConfig> {
    await this.reportRepo.saveConfig(userId, config);
    return config;
  }

  async sendScheduledReports(
    sendPeriod: ReportSendPeriod,
    now = new Date()
  ): Promise<ScheduledReportResult> {
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const previousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const month = previousMonth.getUTCMonth() + 1;
    const year = previousMonth.getUTCFullYear();
    const monthLabel = `${year}-${String(month).padStart(2, '0')}`;

    const dueUserIds = await this.reportRepo.findDueUserIds(sendPeriod, monthStart);
    const result: ScheduledReportResult = { sent: [], skipped: [], failed: [] };
    for (const userId of dueUserIds) {
      try {
        const outcome = await this.reportEmailService.sendScheduledReport(
          userId,
          month,
          year,
          monthStart
        );
        if (outcome === 'sent') {
          result.sent.push(userId);
          console.log(`[ScheduledReportService] Sent user ${userId} the ${monthLabel} report`);
        } else {
          result.skipped.push(userId);
          console.log(`[ScheduledReportService] User ${userId}: already claimed this month`);
        }
      } catch (error) {
        if (error instanceof ReportNotFoundError) {
          result.skipped.push(userId);
          console.log(`[ScheduledReportService] User ${userId}: no report for ${monthLabel}`);
        } else {
          result.failed.push(userId);
          console.error(`[ScheduledReportService] Report for user ${userId} failed:`, error);
        }
      }
    }

    return result;
  }
}

export function createScheduledReportService(dataSource: DataSource): ScheduledReportService {
  const reportRepository = new ReportRepository(dataSource);
  const reportEmailService = new ReportEmailService(
    reportRepository,
    new DashboardRepository(dataSource),
    new BudgetRepository(dataSource)
  );
  return new ScheduledReportService(reportRepository, reportEmailService);
}
