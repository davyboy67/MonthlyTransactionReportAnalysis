import { MAX_FEEDBACK_LENGTH } from '@transaction-report/shared';
import {
  FEEDBACK_PER_DAY,
  FeedbackLimitError,
  FeedbackSendError,
  FeedbackService,
  InvalidFeedbackError,
} from '../src/services/FeedbackService';
import { UserNotFoundError } from '../src/services/AuthService';
import { sendFeedbackEmail } from '../src/services/EmailService';
import type { IFeedbackRepository } from '../src/repositories/feedbackRepository';

jest.mock('../src/services/EmailService', () => ({ sendFeedbackEmail: jest.fn() }));

const USER_ID = 7;
const SENDER = { name: 'Sam Smith', email: 'sam@example.com' };

describe('FeedbackService', () => {
  let feedbackRepo: jest.Mocked<IFeedbackRepository>;
  let service: FeedbackService;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    feedbackRepo = {
      findSender: jest.fn().mockResolvedValue(SENDER),
      claimSend: jest.fn().mockResolvedValue(11),
      releaseClaim: jest.fn().mockResolvedValue(undefined),
    };
    service = new FeedbackService(feedbackRepo);
    jest.mocked(sendFeedbackEmail).mockReset().mockResolvedValue(undefined);
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("should email the trimmed message with the sender's details", async () => {
    await service.submit(USER_ID, '  The chart is great  ');

    expect(feedbackRepo.claimSend).toHaveBeenCalledWith(USER_ID, FEEDBACK_PER_DAY);
    expect(sendFeedbackEmail).toHaveBeenCalledWith(USER_ID, SENDER, 'The chart is great');
    expect(feedbackRepo.releaseClaim).not.toHaveBeenCalled();
  });

  it.each(['', '   ', 'x'.repeat(MAX_FEEDBACK_LENGTH + 1)])(
    'should reject an empty or over-long message without claiming a send',
    async message => {
      await expect(service.submit(USER_ID, message)).rejects.toBeInstanceOf(InvalidFeedbackError);

      expect(feedbackRepo.claimSend).not.toHaveBeenCalled();
      expect(sendFeedbackEmail).not.toHaveBeenCalled();
    }
  );

  it('should accept a message of exactly the maximum length', async () => {
    await service.submit(USER_ID, 'x'.repeat(MAX_FEEDBACK_LENGTH));

    expect(sendFeedbackEmail).toHaveBeenCalled();
  });

  it('should throw UserNotFoundError when the user no longer exists', async () => {
    feedbackRepo.findSender.mockResolvedValue(null);

    await expect(service.submit(USER_ID, 'Hello')).rejects.toBeInstanceOf(UserNotFoundError);
    expect(sendFeedbackEmail).not.toHaveBeenCalled();
  });

  it('should refuse once the daily limit is reached', async () => {
    feedbackRepo.claimSend.mockResolvedValue(null);

    await expect(service.submit(USER_ID, 'Hello')).rejects.toBeInstanceOf(FeedbackLimitError);
    expect(sendFeedbackEmail).not.toHaveBeenCalled();
  });

  it('should release the claim and log only the SES error name when sending fails', async () => {
    jest.mocked(sendFeedbackEmail).mockRejectedValue(
      Object.assign(new Error(`Illegal address: ${SENDER.email}`), {
        name: 'MessageRejected',
        $fault: 'client',
        $metadata: { httpStatusCode: 400 },
      })
    );

    await expect(service.submit(USER_ID, 'Hello')).rejects.toBeInstanceOf(FeedbackSendError);

    expect(feedbackRepo.releaseClaim).toHaveBeenCalledWith(11);
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).toContain('MessageRejected');
    expect(logged).not.toContain(SENDER.email);
  });
});
