import { Router, Request, Response } from 'express';
import { isReportSendPeriod, ReportNotFoundError } from '@transaction-report/shared';
import { requireCanEmailReports } from '../middleware/requireCanEmailReports';
import {
  ManualReportLimitError,
  ReportEmailSendError,
  ReportEmailService,
} from '../services/ReportEmailService';
import { ScheduledReportService } from '../services/ScheduledReportService';

export function createReportRouter(
  reportEmailService: ReportEmailService,
  scheduledReportService: ScheduledReportService
): Router {
  const router = Router();

  router.post('/EmailReport', requireCanEmailReports, async (req: Request, res: Response) => {
    const month = parseInt(req.body?.month);
    const year = parseInt(req.body?.year);
    if (!month || month < 1 || month > 12 || !year) {
      return res.status(400).json({ error: 'month (1-12) and year are required' });
    }

    try {
      await reportEmailService.sendManualReport(req.userId, month, year);
      res.status(204).send();
    } catch (error) {
      if (error instanceof ReportNotFoundError) {
        return res.status(404).json({ error: 'No report for this month' });
      }
      if (error instanceof ManualReportLimitError) {
        return res.status(429).json({ error: error.message });
      }
      if (error instanceof ReportEmailSendError) {
        return res.status(500).json({ error: error.message });
      }
      console.error('Failed to email report:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.get('/ReportConfig', requireCanEmailReports, async (req: Request, res: Response) => {
    try {
      res.json(await scheduledReportService.getConfig(req.userId));
    } catch (error) {
      console.error('Failed to load report config:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.put('/ReportConfig', requireCanEmailReports, async (req: Request, res: Response) => {
    const { autoSend, sendPeriod } = req.body ?? {};
    if (typeof autoSend !== 'boolean' || !isReportSendPeriod(sendPeriod)) {
      return res
        .status(400)
        .json({ error: 'autoSend must be true or false, and sendPeriod a known period' });
    }

    try {
      res.json(await scheduledReportService.saveConfig(req.userId, { autoSend, sendPeriod }));
    } catch (error) {
      console.error('Failed to save report config:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
