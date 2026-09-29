import request from 'supertest';
import express from 'express';
import { ReportNotFoundError, ReportSendPeriod } from '@transaction-report/shared';
import { createReportRouter } from '../src/routes/reportRoutes';
import {
  ManualReportLimitError,
  ReportEmailSendError,
  ReportEmailService,
} from '../src/services/ReportEmailService';
import { ScheduledReportService } from '../src/services/ScheduledReportService';
import { DEMO_USER_ID } from '../src/services/AuthService';

const USER_ID = 42;

describe('Report API Routes', () => {
  let app: express.Application;
  let signedInUserId: number;
  let mockReportEmailService: jest.Mocked<Pick<ReportEmailService, 'sendManualReport'>>;
  let mockScheduledReportService: jest.Mocked<
    Pick<ScheduledReportService, 'getConfig' | 'saveConfig'>
  >;

  beforeEach(() => {
    signedInUserId = USER_ID;
    mockReportEmailService = { sendManualReport: jest.fn().mockResolvedValue(undefined) };
    mockScheduledReportService = {
      getConfig: jest.fn(),
      saveConfig: jest.fn().mockImplementation(async (_userId, config) => config),
    };

    app = express();
    app.use(express.json());
    // stand in for the authenticate middleware
    app.use((req, _res, next) => {
      req.userId = signedInUserId;
      next();
    });
    app.use(
      '/api/v1',
      createReportRouter(
        mockReportEmailService as unknown as ReportEmailService,
        mockScheduledReportService as unknown as ScheduledReportService
      )
    );
  });

  describe('POST /EmailReport', () => {
    it('should email the signed-in user, ignoring any userId in the body', async () => {
      const response = await request(app)
        .post('/api/v1/EmailReport')
        .send({ month: 8, year: 2026, userId: 1 });

      expect(response.status).toBe(204);
      expect(mockReportEmailService.sendManualReport).toHaveBeenCalledWith(USER_ID, 8, 2026);
    });

    it.each([[{ year: 2026 }], [{ month: 0, year: 2026 }], [{ month: 13, year: 2026 }], [{ month: 8 }]])(
      'should reject %j with 400',
      async body => {
        const response = await request(app).post('/api/v1/EmailReport').send(body);

        expect(response.status).toBe(400);
        expect(mockReportEmailService.sendManualReport).not.toHaveBeenCalled();
      }
    );

    it('should refuse the demo account', async () => {
      signedInUserId = DEMO_USER_ID;

      const response = await request(app).post('/api/v1/EmailReport').send({ month: 8, year: 2026 });

      expect(response.status).toBe(403);
      expect(mockReportEmailService.sendManualReport).not.toHaveBeenCalled();
    });

    it('should answer 404 when the month has no report', async () => {
      mockReportEmailService.sendManualReport.mockRejectedValue(new ReportNotFoundError(new Date()));

      const response = await request(app).post('/api/v1/EmailReport').send({ month: 8, year: 2026 });

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('No report for this month');
    });

    it('should answer 429 once the daily limit is reached', async () => {
      mockReportEmailService.sendManualReport.mockRejectedValue(new ManualReportLimitError());

      const response = await request(app).post('/api/v1/EmailReport').send({ month: 8, year: 2026 });

      expect(response.status).toBe(429);
      expect(response.body.error).toBe(new ManualReportLimitError().message);
    });

    it('should say the email failed when it could not be sent', async () => {
      mockReportEmailService.sendManualReport.mockRejectedValue(new ReportEmailSendError());

      const response = await request(app).post('/api/v1/EmailReport').send({ month: 8, year: 2026 });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Could not send the report email');
    });
  });

  describe('GET /ReportConfig', () => {
    it("should return the signed-in user's config", async () => {
      mockScheduledReportService.getConfig.mockResolvedValue({
        autoSend: true,
        sendPeriod: ReportSendPeriod.EndOfMonth,
      });

      const response = await request(app).get('/api/v1/ReportConfig');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ autoSend: true, sendPeriod: ReportSendPeriod.EndOfMonth });
      expect(mockScheduledReportService.getConfig).toHaveBeenCalledWith(USER_ID);
    });

    it('should refuse the demo account', async () => {
      signedInUserId = DEMO_USER_ID;

      const response = await request(app).get('/api/v1/ReportConfig');

      expect(response.status).toBe(403);
      expect(mockScheduledReportService.getConfig).not.toHaveBeenCalled();
    });
  });

  describe('PUT /ReportConfig', () => {
    it('should save the config for the signed-in user', async () => {
      const response = await request(app)
        .put('/api/v1/ReportConfig')
        .send({ autoSend: true, sendPeriod: ReportSendPeriod.EndOfMonth });

      expect(response.status).toBe(200);
      expect(mockScheduledReportService.saveConfig).toHaveBeenCalledWith(USER_ID, {
        autoSend: true,
        sendPeriod: ReportSendPeriod.EndOfMonth,
      });
    });

    it.each([
      [{ autoSend: true, sendPeriod: 0 }],
      [{ autoSend: true, sendPeriod: 3 }],
      [{ autoSend: true, sendPeriod: 'StartOfMonth' }],
      [{ autoSend: true, sendPeriod: '1' }],
      [{ autoSend: 'yes', sendPeriod: ReportSendPeriod.StartOfMonth }],
      [{ sendPeriod: ReportSendPeriod.StartOfMonth }],
    ])('should reject %j with 400', async body => {
      const response = await request(app).put('/api/v1/ReportConfig').send(body);

      expect(response.status).toBe(400);
      expect(mockScheduledReportService.saveConfig).not.toHaveBeenCalled();
    });

    it('should refuse the demo account', async () => {
      signedInUserId = DEMO_USER_ID;

      const response = await request(app)
        .put('/api/v1/ReportConfig')
        .send({ autoSend: true, sendPeriod: ReportSendPeriod.StartOfMonth });

      expect(response.status).toBe(403);
      expect(mockScheduledReportService.saveConfig).not.toHaveBeenCalled();
    });
  });
});
