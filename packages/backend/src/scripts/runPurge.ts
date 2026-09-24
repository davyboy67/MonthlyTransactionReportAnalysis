import 'reflect-metadata';
import { AppDataSource } from '../database/dataSource';
import { AccountPurgeService } from '../services/AccountPurgeService';

AppDataSource.initialize()
  .then(async (dataSource) => {
    const purgedUserIds = await new AccountPurgeService(dataSource).purgeExpiredAccounts();
    console.log(`Purged ${purgedUserIds.length} account(s)`);
    await dataSource.destroy();
  })
  .catch((error) => {
    console.error('Purge failed:', error);
    process.exit(1);
  });
