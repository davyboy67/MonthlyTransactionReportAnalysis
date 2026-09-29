import { ReportNotFoundError, ReportSendPeriod } from '@transaction-report/shared';
import { ScheduledReportService } from '../src/services/ScheduledReportService';
import { ReportEmailSendError, ReportEmailService } from '../src/services/ReportEmailService';
import { IReportRepository } from '../src/repositories/reportRepository';

describe('ScheduledReportService', () => {
  let reportRepo: jest.Mocked<IReportRepository>;
  let sendScheduledReport: jest.Mock;
  let service: ScheduledReportService;

  const FIRST_OF_OCTOBER = new Date('2026-10-01T06:00:00Z');
  const OCTOBER_START = new Date('2026-10-01T00:00:00Z');

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    reportRepo = {
      findRecipient: jest.fn(),
      findConfig: jest.fn().mockResolvedValue(null),
      saveConfig: jest.fn().mockResolvedValue(undefined),
      findDueUserIds: jest.fn().mockResolvedValue([]),
      claimManualSend: jest.fn(),
      claimScheduledSend: jest.fn(),
      markSent: jest.fn(),
    };
    sendScheduledReport = jest.fn().mockResolvedValue('sent');
    service = new ScheduledReportService(reportRepo, {
      sendScheduledReport,
    } as unknown as ReportEmailService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('sendScheduledReports', () => {
    it('should look up the users due on this period since the month began', async () => {
      await service.sendScheduledReports(
        ReportSendPeriod.EndOfMonth,
        new Date('2026-09-30T06:00:00Z')
      );

      expect(reportRepo.findDueUserIds).toHaveBeenCalledWith(
        ReportSendPeriod.EndOfMonth,
        new Date('2026-09-01T00:00:00Z')
      );
    });

    it("should send each due user the previous month's report", async () => {
      reportRepo.findDueUserIds.mockResolvedValue([7, 8]);

      const result = await service.sendScheduledReports(
        ReportSendPeriod.StartOfMonth,
        FIRST_OF_OCTOBER
      );

      expect(sendScheduledReport).toHaveBeenCalledWith(7, 9, 2026, OCTOBER_START);
      expect(sendScheduledReport).toHaveBeenCalledWith(8, 9, 2026, OCTOBER_START);
      expect(result).toEqual({ sent: [7, 8], skipped: [], failed: [] });
    });

    it("should send December's report in January", async () => {
      reportRepo.findDueUserIds.mockResolvedValue([7]);

      await service.sendScheduledReports(
        ReportSendPeriod.StartOfMonth,
        new Date('2027-01-01T06:00:00Z')
      );

      expect(sendScheduledReport).toHaveBeenCalledWith(
        7,
        12,
        2026,
        new Date('2027-01-01T00:00:00Z')
      );
    });

    it('should skip a missing report or a claimed month, and count only errors as failed', async () => {
      reportRepo.findDueUserIds.mockResolvedValue([7, 8, 9, 10]);
      sendScheduledReport
        .mockRejectedValueOnce(new ReportNotFoundError(new Date()))
        .mockResolvedValueOnce('alreadyClaimed')
        .mockRejectedValueOnce(new ReportEmailSendError())
        .mockResolvedValueOnce('sent');

      const result = await service.sendScheduledReports(
        ReportSendPeriod.StartOfMonth,
        FIRST_OF_OCTOBER
      );

      expect(result).toEqual({ sent: [10], skipped: [7, 8], failed: [9] });
    });

    it('should send one user at a time', async () => {
      reportRepo.findDueUserIds.mockResolvedValue([7, 8]);
      let finishFirstSend!: () => void;
      sendScheduledReport.mockImplementationOnce(
        () => new Promise(resolve => (finishFirstSend = () => resolve('sent')))
      );

      const run = service.sendScheduledReports(ReportSendPeriod.StartOfMonth, FIRST_OF_OCTOBER);
      await new Promise(resolve => setImmediate(resolve));

      expect(sendScheduledReport).toHaveBeenCalledTimes(1);
      finishFirstSend();
      await run;
      expect(sendScheduledReport).toHaveBeenCalledTimes(2);
    });
  });

  describe('getConfig', () => {
    it('should default to auto-send off at the start of the month when the user has no row', async () => {
      await expect(service.getConfig(7)).resolves.toEqual({
        autoSend: false,
        sendPeriod: ReportSendPeriod.StartOfMonth,
      });
    });

    it('should return the stored config', async () => {
      reportRepo.findConfig.mockResolvedValue({
        autoSend: true,
        sendPeriod: ReportSendPeriod.EndOfMonth,
      });

      await expect(service.getConfig(7)).resolves.toEqual({
        autoSend: true,
        sendPeriod: ReportSendPeriod.EndOfMonth,
      });
    });
  });

  it('should save the config for the user and return it', async () => {
    const config = { autoSend: true, sendPeriod: ReportSendPeriod.EndOfMonth };

    await expect(service.saveConfig(7, config)).resolves.toEqual(config);

    expect(reportRepo.saveConfig).toHaveBeenCalledWith(7, config);
  });
});
