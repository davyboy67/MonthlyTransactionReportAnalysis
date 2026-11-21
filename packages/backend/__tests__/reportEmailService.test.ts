import { IReportAnalysis, ReportNotFoundError, TransactionType } from '@transaction-report/shared';
import {
  MANUAL_REPORT_EMAILS_PER_DAY,
  ManualReportLimitError,
  ReportEmailSendError,
  ReportEmailService,
} from '../src/services/ReportEmailService';
import { IReportRepository } from '../src/repositories/reportRepository';
import { IDashboardRepository } from '../src/repositories/dashboardRepository';
import { IBudgetRepository } from '../src/repositories/budgetRepository';
import { sendReportEmail } from '../src/services/EmailService';
import { buildReportPdf } from '../src/services/PdfReportBuilder';

jest.mock('../src/services/EmailService', () => ({ sendReportEmail: jest.fn() }));
jest.mock('../src/services/PdfReportBuilder', () => ({ buildReportPdf: jest.fn() }));

const USER_EMAIL = 'sam@example.com';
const MONTH_START = new Date('2026-10-01T00:00:00Z');

const report: IReportAnalysis = {
  Date: new Date('2026-08-31'),
  TotalIncome: 5000,
  TotalExpenses: 2000,
  TotalSavings: 500,
  CategorySummaries: [],
};

describe('ReportEmailService', () => {
  let reportRepo: jest.Mocked<IReportRepository>;
  let dashboardRepo: jest.Mocked<
    Pick<
      IDashboardRepository,
      'getReportForMonth' | 'getReportIdForMonth' | 'getReportsBefore' | 'resolvePayDays'
    >
  >;
  let errorSpy: jest.SpyInstance;
  let service: ReportEmailService;

  beforeEach(() => {
    jest.mocked(sendReportEmail).mockReset().mockResolvedValue(undefined);
    jest.mocked(buildReportPdf).mockReset().mockResolvedValue(Buffer.from('%PDF'));
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    reportRepo = {
      findRecipient: jest.fn().mockResolvedValue({ email: USER_EMAIL, firstName: 'Sam' }),
      findConfig: jest.fn(),
      saveConfig: jest.fn(),
      findDueUserIds: jest.fn(),
      claimManualSend: jest.fn().mockResolvedValue(41),
      claimScheduledSend: jest.fn().mockResolvedValue(42),
      markSent: jest.fn().mockResolvedValue(undefined),
    };
    dashboardRepo = {
      getReportForMonth: jest.fn().mockResolvedValue(report),
      getReportIdForMonth: jest.fn().mockResolvedValue(31),
      getReportsBefore: jest.fn().mockResolvedValue([]),
      resolvePayDays: jest.fn().mockResolvedValue({ previousMonth: 25, targetMonth: 25 }),
    };
    const budgetRepo = { findByUserAndMonth: jest.fn().mockResolvedValue(null) };

    service = new ReportEmailService(
      reportRepo,
      dashboardRepo as unknown as IDashboardRepository,
      budgetRepo as unknown as IBudgetRepository
    );
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  describe('sendManualReport', () => {
    it('should claim the send before building or emailing anything, then mark it sent', async () => {
      await service.sendManualReport(7, 8, 2026);

      expect(reportRepo.claimManualSend).toHaveBeenCalledWith(7, 31, MANUAL_REPORT_EMAILS_PER_DAY);
      expect(reportRepo.claimManualSend.mock.invocationCallOrder[0]).toBeLessThan(
        jest.mocked(buildReportPdf).mock.invocationCallOrder[0]
      );
      expect(sendReportEmail).toHaveBeenCalledWith(USER_EMAIL, 'Sam', 8, 2026, expect.any(Buffer));
      expect(reportRepo.markSent).toHaveBeenCalledWith(41);
    });

    it('should build the PDF from insights compared with up to 6 earlier reports', async () => {
      const earlier = { ...report, Date: new Date('2026-07-31'), TotalExpenses: 1000 };
      dashboardRepo.getReportsBefore.mockResolvedValue([earlier]);

      await service.sendManualReport(7, 8, 2026);

      expect(dashboardRepo.getReportsBefore).toHaveBeenCalledWith(7, 8, 2026, 6);
      expect(dashboardRepo.resolvePayDays).toHaveBeenCalledWith(7, 8, 2026);
      expect(dashboardRepo.resolvePayDays).toHaveBeenCalledWith(7, 7, 2026);
      const [insights] = jest.mocked(buildReportPdf).mock.calls[0];
      expect(insights.baselineMonths).toBe(1);
      expect(insights.expenses.comparison?.change).toBe(1000);
    });

    it('should place drawdown days on the dates the database returns, whatever the time zone', async () => {
      const salary = {
        Date: new Date(2026, 6, 25),
        Description: 'Salary',
        Amount: 5000,
        Category: 'Income',
        Merchant: 'Employer',
        Type: TransactionType.Income,
      };
      const rent = { ...salary, Date: new Date(2026, 7, 1), Description: 'Rent', Amount: 2000, Category: 'Housing', Merchant: 'Landlord', Type: TransactionType.Expense };
      dashboardRepo.getReportForMonth.mockResolvedValue({
        ...report,
        Date: new Date(2026, 7, 31),
        CategorySummaries: [
          { CategoryName: 'Income', TotalAmount: 5000, Transactions: [salary] },
          { CategoryName: 'Housing', TotalAmount: 2000, Transactions: [rent] },
        ],
      });

      await service.sendManualReport(7, 8, 2026);

      const [insights] = jest.mocked(buildReportPdf).mock.calls[0];
      const points = insights.drawdown!.points;
      const rentDay = points.find(p => p.date.getTime() === new Date(2026, 7, 1).getTime());
      expect(points[0].date).toEqual(new Date(2026, 6, 25));
      expect(points[0].milestones).toContainEqual({ kind: 'income', amount: 5000 });
      expect(rentDay?.remaining).toBe(3000);
      expect(points[points.length - 1].date).toEqual(new Date(2026, 7, 24));
    });

    it('should refuse once the daily limit is reached, before building anything', async () => {
      reportRepo.claimManualSend.mockResolvedValue(null);

      await expect(service.sendManualReport(7, 8, 2026)).rejects.toBeInstanceOf(
        ManualReportLimitError
      );

      expect(buildReportPdf).not.toHaveBeenCalled();
      expect(sendReportEmail).not.toHaveBeenCalled();
    });

    it('should not claim a send for a month with no report', async () => {
      dashboardRepo.getReportForMonth.mockResolvedValue(null);
      dashboardRepo.getReportIdForMonth.mockResolvedValue(null);

      await expect(service.sendManualReport(7, 8, 2026)).rejects.toBeInstanceOf(
        ReportNotFoundError
      );

      expect(reportRepo.claimManualSend).not.toHaveBeenCalled();
    });
  });

  describe('when the email fails', () => {
    it('should log the SES error name without the recipient, and leave the claim unmarked', async () => {
      jest.mocked(sendReportEmail).mockRejectedValue(
        Object.assign(new Error(`Email address is not verified: ${USER_EMAIL}`), {
          name: 'MessageRejected',
          $fault: 'client',
          $metadata: { httpStatusCode: 400 },
        })
      );

      await expect(service.sendManualReport(7, 8, 2026)).rejects.toBeInstanceOf(
        ReportEmailSendError
      );

      expect(reportRepo.markSent).not.toHaveBeenCalled();
      const logged = JSON.stringify(errorSpy.mock.calls);
      expect(logged).toContain('MessageRejected');
      expect(logged).not.toContain(USER_EMAIL);
    });

    it('should log the message of a failure that is not an AWS error', async () => {
      jest
        .mocked(sendReportEmail)
        .mockRejectedValue(new Error('Could not load credentials from any providers'));

      await expect(service.sendManualReport(7, 8, 2026)).rejects.toBeInstanceOf(
        ReportEmailSendError
      );

      expect(JSON.stringify(errorSpy.mock.calls)).toContain('Could not load credentials');
    });
  });

  it('should not fail an email that went out when marking it sent fails', async () => {
    reportRepo.markSent.mockRejectedValue(new Error('connection reset'));

    await expect(service.sendManualReport(7, 8, 2026)).resolves.toBeUndefined();

    expect(sendReportEmail).toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
  });

  describe('sendScheduledReport', () => {
    it("should claim this month's scheduled send and mark it sent", async () => {
      await expect(service.sendScheduledReport(7, 9, 2026, MONTH_START)).resolves.toBe('sent');

      expect(reportRepo.claimScheduledSend).toHaveBeenCalledWith(7, 31, MONTH_START);
      expect(reportRepo.markSent).toHaveBeenCalledWith(42);
    });

    it('should send nothing when another run already claimed this month', async () => {
      reportRepo.claimScheduledSend.mockResolvedValue(null);

      await expect(service.sendScheduledReport(7, 9, 2026, MONTH_START)).resolves.toBe(
        'alreadyClaimed'
      );

      expect(buildReportPdf).not.toHaveBeenCalled();
      expect(sendReportEmail).not.toHaveBeenCalled();
    });
  });
});
