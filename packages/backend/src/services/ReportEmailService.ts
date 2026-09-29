import { IReportAnalysis, ReportNotFoundError } from '@transaction-report/shared';
import type { IDashboardRepository } from '../repositories/dashboardRepository';
import type { IBudgetRepository } from '../repositories/budgetRepository';
import type { IReportRepository, ReportRecipient } from '../repositories/reportRepository';
import { buildReportPdf } from './PdfReportBuilder';
import { sendReportEmail } from './EmailService';

export const MANUAL_REPORT_EMAILS_PER_DAY = 5;

export class ManualReportLimitError extends Error {
  constructor() {
    super(
      `You've reached the limit of ${MANUAL_REPORT_EMAILS_PER_DAY} report emails in 24 hours. Try again later.`
    );
    this.name = 'ManualReportLimitError';
  }
}

export class ReportEmailSendError extends Error {
  constructor() {
    super('Could not send the report email');
    this.name = 'ReportEmailSendError';
  }
}

interface MonthlyReport {
  userId: number;
  month: number;
  year: number;
  recipient: ReportRecipient;
  report: IReportAnalysis;
  reportAnalysisId: number;
}

export class ReportEmailService {
  constructor(
    private reportRepo: IReportRepository,
    private dashboardRepo: IDashboardRepository,
    private budgetRepo: IBudgetRepository
  ) {}

  async sendManualReport(userId: number, month: number, year: number): Promise<void> {
    const monthlyReport = await this.loadMonthlyReport(userId, month, year);
    const logId = await this.reportRepo.claimManualSend(
      userId,
      monthlyReport.reportAnalysisId,
      MANUAL_REPORT_EMAILS_PER_DAY
    );
    if (logId === null) {
      throw new ManualReportLimitError();
    }
    await this.send(logId, monthlyReport);
  }

  async sendScheduledReport(
    userId: number,
    month: number,
    year: number,
    monthStart: Date
  ): Promise<'sent' | 'alreadyClaimed'> {
    const monthlyReport = await this.loadMonthlyReport(userId, month, year);
    const logId = await this.reportRepo.claimScheduledSend(
      userId,
      monthlyReport.reportAnalysisId,
      monthStart
    );
    if (logId === null) {
      return 'alreadyClaimed';
    }
    await this.send(logId, monthlyReport);
    return 'sent';
  }

  private async loadMonthlyReport(
    userId: number,
    month: number,
    year: number
  ): Promise<MonthlyReport> {
    const recipient = await this.reportRepo.findRecipient(userId);
    if (!recipient) throw new Error(`User ${userId} not found`);

    const [report, reportAnalysisId] = await Promise.all([
      this.dashboardRepo.getReportForMonth(userId, month, year),
      this.dashboardRepo.getReportIdForMonth(userId, month, year),
    ]);
    if (!report || reportAnalysisId === null) {
      throw new ReportNotFoundError(new Date(Date.UTC(year, month - 1, 1)));
    }

    return { userId, month, year, recipient, report, reportAnalysisId };
  }

  private async send(logId: number, monthlyReport: MonthlyReport): Promise<void> {
    const { userId, month, year, recipient, report } = monthlyReport;
    const budget = await this.budgetRepo.findByUserAndMonth(userId, month, year);
    const pdfBuffer = await buildReportPdf(report, budget, recipient.firstName, month, year);

    try {
      await sendReportEmail(recipient.email, recipient.firstName, month, year, pdfBuffer);
    } catch (err) {
      // SMTP errors, the ones with a code, list the recipient's address, so only the code is logged.
      const { code, responseCode, message } = err as {
        code?: string;
        responseCode?: number;
        message?: string;
      };
      console.error(
        `[ReportEmailService] Email for user ${userId} failed:`,
        code ? { code, responseCode } : message
      );
      throw new ReportEmailSendError();
    }

    try {
      await this.reportRepo.markSent(logId);
    } catch (error) {
      console.error(
        `[ReportEmailService] Email for user ${userId} went out but report_log ${logId} was not updated:`,
        error
      );
    }
  }
}
