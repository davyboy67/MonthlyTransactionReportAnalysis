import { DataSource, Repository } from 'typeorm';
import { MAX_FEEDBACK_LENGTH } from '@transaction-report/shared';
import { Users } from '../entities/Users';
import { sendFeedbackEmail } from './EmailService';
import { UserNotFoundError } from './AuthService';

export class InvalidFeedbackError extends Error {
  constructor() {
    super(`Feedback must be between 1 and ${MAX_FEEDBACK_LENGTH} characters`);
    this.name = 'InvalidFeedbackError';
  }
}

export class FeedbackSendError extends Error {
  constructor() {
    super('Could not send your feedback');
    this.name = 'FeedbackSendError';
  }
}

export class FeedbackService {
  private usersRepository: Repository<Users>;

  constructor(dataSource: DataSource) {
    this.usersRepository = dataSource.getRepository(Users);
  }

  async submit(userId: number, message: string): Promise<void> {
    const trimmed = message.trim();
    if (!trimmed || trimmed.length > MAX_FEEDBACK_LENGTH) {
      throw new InvalidFeedbackError();
    }

    const user = await this.usersRepository.findOne({ where: { user_id: userId } });
    if (!user) throw new UserNotFoundError();

    try {
      await sendFeedbackEmail(
        {
          userId,
          name: `${user.first_name.trim()} ${user.last_name.trim()}`,
          email: user.email,
        },
        trimmed
      );
    } catch (err) {
      // SMTP errors, the ones with a code, list addresses, so only the code is logged.
      const { code, responseCode, message: errorMessage } = err as {
        code?: string;
        responseCode?: number;
        message?: string;
      };
      console.error(
        `[FeedbackService] Feedback from user ${userId} failed:`,
        code ? { code, responseCode } : errorMessage
      );
      throw new FeedbackSendError();
    }
  }
}
