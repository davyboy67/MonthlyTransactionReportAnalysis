import 'dotenv/config';
import 'reflect-metadata';
import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { AppDataSource } from './database/dataSource';
import { DashboardRepository } from './repositories/dashboardRepository';
import { ReferenceDataRepository } from './repositories/referenceDataRepository';
import { DashboardService } from './services/DashboardService';
import { createDashboardRouter } from './routes/dashboardRoutes';
import { BudgetRepository } from './repositories/budgetRepository';
import { BudgetService } from './services/BudgetService';
import { createBudgetRouter } from './routes/budgetRoutes';
import { ReportRepository } from './repositories/reportRepository';
import { ReportEmailService } from './services/ReportEmailService';
import { ScheduledReportService } from './services/ScheduledReportService';
import { createReportRouter } from './routes/reportRoutes';
import { AuthService } from './services/AuthService';
import { createAuthRouter } from './routes/authRoutes';
import { PasswordResetRepository } from './repositories/passwordResetRepository';
import { PasswordResetService } from './services/PasswordResetService';
import { createPasswordResetRouter } from './routes/passwordResetRoutes';
import { describeError } from './services/describeError';
import { FeedbackRepository } from './repositories/feedbackRepository';
import { FeedbackService } from './services/FeedbackService';
import { createFeedbackRouter } from './routes/feedbackRoutes';
import { mountApi } from './routes/mountApi';
import { EmailVerificationRepository } from './repositories/emailVerificationRepository';
import { EmailVerificationService } from './services/EmailVerificationService';
import { createEmailVerificationRouter } from './routes/emailVerificationRoutes';
import {
  StatementExtractionService,
  TransactionInfoHandler,
  DataAnalysisService,
} from '@transaction-report/shared';
import { RateLimitRepository } from './repositories/rateLimitRepository';
import { RateLimitService } from './services/RateLimitService';

export async function createApp(): Promise<Application> {
  const app: Application = express();

  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }

  app.use(
    cors({
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      database: AppDataSource.isInitialized ? 'connected' : 'disconnected',
    });
  });

  const dashboardRepository = new DashboardRepository(AppDataSource);
  const referenceDataRepository = new ReferenceDataRepository(AppDataSource);
  const statementExtractionService = new StatementExtractionService();
  const transactionInfoHandler = new TransactionInfoHandler(
    await referenceDataRepository.getMerchantRules()
  );
  const dataAnalysisService = new DataAnalysisService(transactionInfoHandler, false);
  const dashboardService = new DashboardService(
    dashboardRepository,
    statementExtractionService,
    dataAnalysisService,
    referenceDataRepository
  );
  const dashboardRouter = createDashboardRouter(dashboardService);

  const budgetRepository = new BudgetRepository(AppDataSource);
  const budgetService = new BudgetService(budgetRepository, referenceDataRepository);
  const budgetRouter = createBudgetRouter(budgetService);

  const reportRepository = new ReportRepository(AppDataSource);
  const reportEmailService = new ReportEmailService(
    reportRepository,
    dashboardRepository,
    budgetRepository
  );
  const scheduledReportService = new ScheduledReportService(reportRepository, reportEmailService);
  const reportRouter = createReportRouter(reportEmailService, scheduledReportService);

  const rateLimitRepository = new RateLimitRepository(AppDataSource);
  const rateLimitService = new RateLimitService(rateLimitRepository);

  const emailVerificationService = new EmailVerificationService(
    new EmailVerificationRepository(AppDataSource)
  );
  const authService = new AuthService(AppDataSource, rateLimitService, emailVerificationService);
  const authRouter = createAuthRouter(authService);
  const emailVerificationRouter = createEmailVerificationRouter(
    emailVerificationService,
    authService
  );

  const passwordResetService = new PasswordResetService(new PasswordResetRepository(AppDataSource));
  const passwordResetRouter = createPasswordResetRouter(passwordResetService);

  const feedbackRepository = new FeedbackRepository(AppDataSource);
  const feedbackService = new FeedbackService(feedbackRepository);
  const feedbackRouter = createFeedbackRouter(feedbackService);

  mountApi(
    app,
    [authRouter, passwordResetRouter, emailVerificationRouter],
    [dashboardRouter, budgetRouter, reportRouter, feedbackRouter]
  );

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled error:', describeError(err));
    res.status(500).json({
      error: 'Internal server error',
      ...(process.env.NODE_ENV === 'development' && { details: err.message }),
    });
  });

  return app;
}
