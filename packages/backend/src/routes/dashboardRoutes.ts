import { Router, Request, Response } from 'express';
import multer from 'multer';
import {
  Bank,
  EmptyStatementError,
  isBank,
  MalformedStatementError,
  NoTransactionsInPeriodError,
} from '@transaction-report/shared';
import { IDashboardService } from '../services/DashboardService';
import { DashboardSaveInfoRequest } from '../models/types';

const upload = multer({ storage: multer.memoryStorage() });

export function createDashboardRouter(dashboardService: IDashboardService): Router {
  const router = Router();

  // POST /api/v1/SaveReportInformation
  router.post('/SaveReportInformation', async (req: Request, res: Response) => {
    try {
      const request = req.body as DashboardSaveInfoRequest;

      await dashboardService.saveDashboardDetails(req.userId, request.ReportAnalysis);

      res.status(200).send();
    } catch (error) {
      console.error('Error saving report information:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/v1/GetCategories
  router.get('/GetCategories', async (_req: Request, res: Response) => {
    try {
      res.json({ categories: await dashboardService.getCategories() });
    } catch (error) {
      console.error('Error fetching categories:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/v1/GetReportForMonth?month=X&year=Y
  router.get('/GetReportForMonth', async (req: Request, res: Response) => {
    try {
      const month = parseInt(req.query.month as string);
      const year = parseInt(req.query.year as string);
      if (!month || !year) {
        return res.status(400).json({ error: 'month and year are required' });
      }
      const response = await dashboardService.getReportForMonth(req.userId, month, year);
      res.json(response);
    } catch (error) {
      console.error('Error fetching report for month:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/v1/GetTrendAnalysis?months=N
  router.get('/GetTrendAnalysis', async (req: Request, res: Response) => {
    try {
      const months = Math.min(parseInt(req.query.months as string) || 12, 12);
      const response = await dashboardService.getTrendAnalysis(req.userId, months);
      res.json(response);
    } catch (error) {
      console.error('Error fetching trend analysis:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/v1/GetPayDays?month=X&year=Y
  router.get('/GetPayDays', async (req: Request, res: Response) => {
    try {
      const month = parseInt(req.query.month as string);
      const year = parseInt(req.query.year as string);
      if (!month || month < 1 || month > 12 || !year) {
        return res.status(400).json({ error: 'month (1-12) and year are required' });
      }
      const payDays = await dashboardService.getPayDays(req.userId, month, year);
      res.json(payDays);
    } catch (error) {
      console.error('Error fetching pay days:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PUT /api/v1/UpdateTransactionCategories
  router.put('/UpdateTransactionCategories', async (req: Request, res: Response) => {
    try {
      const { updates } = req.body as { updates: Array<{ id: number; category: string }> };
      if (!Array.isArray(updates) || updates.length === 0) {
        return res.status(400).json({ error: 'updates must be a non-empty array' });
      }
      const validCategories = new Set((await dashboardService.getCategories()).map(c => c.name));
      if (updates.some(u => !validCategories.has(u.category))) {
        return res.status(400).json({ error: 'unknown category' });
      }
      const updated = await dashboardService.updateTransactionCategories(req.userId, updates);
      res.json({ success: true, updated });
    } catch (error) {
      console.error('Error updating transaction categories:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/v1/ProcessStatementFile
  router.post(
    '/ProcessStatementFile',
    upload.single('file'),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: 'No file uploaded' });
        }

        // The month being viewed decides which cycle is pulled out of the file.
        const month = parseInt(req.body?.month);
        const year = parseInt(req.body?.year);
        if (!month || month < 1 || month > 12 || !year) {
          return res.status(400).json({ error: 'month (1-12) and year are required' });
        }

        const previousMonth = parseInt(req.body?.payDayPrevious);
        const targetMonth = parseInt(req.body?.payDayTarget);
        if (
          !previousMonth || previousMonth < 1 || previousMonth > 31 ||
          !targetMonth || targetMonth < 1 || targetMonth > 31
        ) {
          return res
            .status(400)
            .json({ error: 'payDayPrevious and payDayTarget must be between 1 and 31' });
        }

        const bank = req.body?.bank;
        if (!isBank(bank)) {
          return res
            .status(400)
            .json({ error: `bank must be one of: ${Object.values(Bank).join(', ')}` });
        }

        const reportAnalysis = await dashboardService.processStatementFile(
          req.userId,
          month,
          year,
          req.file.buffer,
          { previousMonth, targetMonth },
          bank
        );

        res.json({ ReportAnalysis: reportAnalysis });
      } catch (error) {
        if (
          error instanceof NoTransactionsInPeriodError ||
          error instanceof EmptyStatementError ||
          error instanceof MalformedStatementError
        ) {
          return res.status(400).json({ error: error.message });
        }
        console.error('Error processing statement file:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  return router;
}
