import 'reflect-metadata';
import serverlessExpress from '@vendia/serverless-express';
import { APIGatewayProxyEvent, Context } from 'aws-lambda';
import { isReportSendPeriod } from '@transaction-report/shared';
import { createApp } from './app';
import { AppDataSource } from './database/dataSource';
import { AccountPurgeService } from './services/AccountPurgeService';
import { createScheduledReportService } from './services/ScheduledReportService';

interface ScheduledTaskEvent {
  task: string;
  sendPeriod?: unknown;
}

const PURGE_TASK = 'purgeDeletedAccounts';
const SCHEDULED_REPORTS_TASK = 'sendScheduledReports';

type ServerlessExpressHandler = (event: APIGatewayProxyEvent, context: Context) => Promise<unknown>;

let serverlessExpressInstance: ServerlessExpressHandler | undefined;

async function initializeDataSource(): Promise<void> {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }
}

export const handler = async (
  event: APIGatewayProxyEvent | ScheduledTaskEvent,
  context: Context
): Promise<unknown> => {
  const { task, sendPeriod } = event as ScheduledTaskEvent;

  if (task === PURGE_TASK) {
    await initializeDataSource();
    const purgedUserIds = await new AccountPurgeService(AppDataSource).purgeExpiredAccounts();
    return { purged: purgedUserIds.length };
  }

  if (task === SCHEDULED_REPORTS_TASK) {
    if (!isReportSendPeriod(sendPeriod)) {
      throw new Error(`Unknown sendPeriod ${JSON.stringify(sendPeriod)}`);
    }
    await initializeDataSource();
    const { sent, skipped, failed } =
      await createScheduledReportService(AppDataSource).sendScheduledReports(sendPeriod);
    return { sent: sent.length, skipped: skipped.length, failed: failed.length };
  }

  if (!serverlessExpressInstance) {
    console.log('Initializing Express app');
    const app = await createApp();
    serverlessExpressInstance = serverlessExpress({ app }) as unknown as ServerlessExpressHandler;
  }

  return serverlessExpressInstance(event as APIGatewayProxyEvent, context);
};
