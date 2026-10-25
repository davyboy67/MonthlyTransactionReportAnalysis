import { IRateLimitRepository } from '../repositories/rateLimitRepository';

export enum RateLimitStatus {
  UnderMaxAttempts,
  MaxAttemptsReached,
}

const MAX_FAILED_ATTEMPTS = 5;

export interface IRateLimitService {
  checkRateLimit(ipAddress: string): Promise<RateLimitStatus>;
  recordFailedAttempt(ipAddress: string): Promise<RateLimitStatus>;
}

export class RateLimitService implements IRateLimitService {
  constructor(private rateLimitRepository: IRateLimitRepository) {}

  async checkRateLimit(ipAddress: string): Promise<RateLimitStatus> {
    const count = await this.rateLimitRepository.getFailedAttemptCount(ipAddress);
    return toStatus(count);
  }

  async recordFailedAttempt(ipAddress: string): Promise<RateLimitStatus> {
    const count = await this.rateLimitRepository.recordFailedAttempt(ipAddress);
    return toStatus(count);
  }
}

function toStatus(failedAttemptCount: number): RateLimitStatus {
  return failedAttemptCount >= MAX_FAILED_ATTEMPTS
    ? RateLimitStatus.MaxAttemptsReached
    : RateLimitStatus.UnderMaxAttempts;
}
