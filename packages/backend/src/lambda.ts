import 'reflect-metadata';
import serverlessExpress from '@vendia/serverless-express';
import { APIGatewayProxyEvent, Context } from 'aws-lambda';
import { createApp } from './app';
import { AppDataSource } from './database/dataSource';
import { AccountPurgeService } from './services/AccountPurgeService';

interface ScheduledTaskEvent {
  task: string;
}

const PURGE_TASK = 'purgeDeletedAccounts';

type ServerlessExpressHandler = (event: APIGatewayProxyEvent, context: Context) => Promise<unknown>;

let serverlessExpressInstance: ServerlessExpressHandler | undefined;

export const handler = async (
  event: APIGatewayProxyEvent | ScheduledTaskEvent,
  context: Context
): Promise<unknown> => {
  if ((event as ScheduledTaskEvent).task === PURGE_TASK) {
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    const purgedUserIds = await new AccountPurgeService(AppDataSource).purgeExpiredAccounts();
    return { purged: purgedUserIds.length };
  }

  if (!serverlessExpressInstance) {
    console.log('Initializing Express app');
    const app = await createApp();
    serverlessExpressInstance = serverlessExpress({ app }) as unknown as ServerlessExpressHandler;
  }

  return serverlessExpressInstance(event as APIGatewayProxyEvent, context);
};
