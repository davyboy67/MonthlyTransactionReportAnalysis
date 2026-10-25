import 'reflect-metadata';
import { AppDataSource } from '../database/dataSource';
import { RateLimitRepository } from '../repositories/rateLimitRepository';

AppDataSource.initialize()
  .then(async dataSource => {
    const deleted = await new RateLimitRepository(dataSource).deleteExpired();
    console.log(`Deleted ${deleted} expired rate-limit row(s)`);
    await dataSource.destroy();
  })
  .catch(error => {
    console.error('Rate-limit purge failed:', error);
    process.exit(1);
  });
