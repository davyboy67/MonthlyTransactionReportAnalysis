import 'reflect-metadata';
import { isReportSendPeriod, ReportSendPeriod } from '@transaction-report/shared';
import { AppDataSource } from '../database/dataSource';
import { createScheduledReportService } from '../services/ScheduledReportService';

const sendPeriod = ReportSendPeriod[process.argv[2] as keyof typeof ReportSendPeriod];

if (!isReportSendPeriod(sendPeriod)) {
  console.error('Usage: npm run backend:send-reports -- StartOfMonth|EndOfMonth');
  process.exit(1);
}

AppDataSource.initialize()
  .then(async (dataSource) => {
    const { sent, skipped, failed } =
      await createScheduledReportService(dataSource).sendScheduledReports(sendPeriod);
    console.log(`Sent ${sent.length}, skipped ${skipped.length}, failed ${failed.length}`);
    await dataSource.destroy();
  })
  .catch((error) => {
    console.error('Scheduled reports failed:', error);
    process.exit(1);
  });
