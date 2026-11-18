import { MAX_FEEDBACK_LENGTH } from '@transaction-report/shared';
import type { IFeedbackRepository } from '../repositories/feedbackRepository';
import { sendFeedbackEmail } from './EmailService';
import { describeSendError } from './sendError';
import { UserNotFoundError } from './AuthService';

export const FEEDBACK_PER_DAY = 5;

export class InvalidFeedbackError extends Error {
  constructor() {
    super(`Feedback must be between 1 and ${MAX_FEEDBACK_LENGTH} characters`);
    this.name = 'InvalidFeedbackError';
  }
}

export class FeedbackLimitError extends Error {
  constructor() {
    super(
      `You've reached the limit of ${FEEDBACK_PER_DAY} feedback messages in 24 hours. Try again later.`
    );
    this.name = 'FeedbackLimitError';
  }
}

export class FeedbackSendError extends Error {
  constructor() {
    super('Could not send your feedback');
    this.name = 'FeedbackSendError';
  }
}

export class FeedbackService {
  constructor(private feedbackRepo: IFeedbackRepository) {}

  async submit(userId: number, message: string): Promise<void> {
    const trimmed = message.trim();
    if (!trimmed || trimmed.length > MAX_FEEDBACK_LENGTH) {
      throw new InvalidFeedbackError();
    }

    const sender = await this.feedbackRepo.findSender(userId);
    if (!sender) throw new UserNotFoundError();

    const claimId = await this.feedbackRepo.claimSend(userId, FEEDBACK_PER_DAY);
    if (claimId === null) throw new FeedbackLimitError();

    try {
      await sendFeedbackEmail(userId, sender, trimmed);
    } catch (err) {
      console.error(`[FeedbackService] Feedback from user ${userId} failed:`, describeSendError(err));
      await this.feedbackRepo.releaseClaim(claimId);
      throw new FeedbackSendError();
    }
  }
}
