import request from 'supertest';
import express from 'express';
import { createFeedbackRouter } from '../src/routes/feedbackRoutes';
import {
  FeedbackLimitError,
  FeedbackSendError,
  FeedbackService,
  InvalidFeedbackError,
} from '../src/services/FeedbackService';
import { DEMO_USER_ID, UserNotFoundError } from '../src/services/AuthService';

const USER_ID = 42;

describe('Feedback API Routes', () => {
  let app: express.Application;
  let signedInUserId: number;
  let mockFeedbackService: jest.Mocked<Pick<FeedbackService, 'submit'>>;

  beforeEach(() => {
    signedInUserId = USER_ID;
    mockFeedbackService = { submit: jest.fn().mockResolvedValue(undefined) };

    app = express();
    app.use(express.json());
    // stand in for the authenticate middleware
    app.use((req, _res, next) => {
      req.userId = signedInUserId;
      next();
    });
    app.use('/api/v1', createFeedbackRouter(mockFeedbackService as unknown as FeedbackService));
  });

  describe('POST /SubmitFeedback', () => {
    it('should send feedback as the signed-in user, ignoring any userId in the body', async () => {
      const response = await request(app)
        .post('/api/v1/SubmitFeedback')
        .send({ message: 'The chart is great', userId: 1 });

      expect(response.status).toBe(204);
      expect(mockFeedbackService.submit).toHaveBeenCalledWith(USER_ID, 'The chart is great');
    });

    it('should return 403 for the demo account', async () => {
      signedInUserId = DEMO_USER_ID;

      const response = await request(app)
        .post('/api/v1/SubmitFeedback')
        .send({ message: 'spam' });

      expect(response.status).toBe(403);
      expect(mockFeedbackService.submit).not.toHaveBeenCalled();
    });

    it('should return 400 when the message is missing', async () => {
      const response = await request(app).post('/api/v1/SubmitFeedback').send({});

      expect(response.status).toBe(400);
      expect(mockFeedbackService.submit).not.toHaveBeenCalled();
    });

    it('should return 400 when the service rejects the message', async () => {
      mockFeedbackService.submit.mockRejectedValue(new InvalidFeedbackError());

      const response = await request(app)
        .post('/api/v1/SubmitFeedback')
        .send({ message: '   ' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe(new InvalidFeedbackError().message);
    });

    it('should return 404 when the user no longer exists', async () => {
      mockFeedbackService.submit.mockRejectedValue(new UserNotFoundError());

      const response = await request(app)
        .post('/api/v1/SubmitFeedback')
        .send({ message: 'Bug report' });

      expect(response.status).toBe(404);
    });

    it('should return 429 once the daily limit is reached', async () => {
      mockFeedbackService.submit.mockRejectedValue(new FeedbackLimitError());

      const response = await request(app)
        .post('/api/v1/SubmitFeedback')
        .send({ message: 'Bug report' });

      expect(response.status).toBe(429);
      expect(response.body.error).toBe(new FeedbackLimitError().message);
    });

    it('should return 500 when the email cannot be sent', async () => {
      mockFeedbackService.submit.mockRejectedValue(new FeedbackSendError());

      const response = await request(app)
        .post('/api/v1/SubmitFeedback')
        .send({ message: 'Bug report' });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Could not send your feedback');
    });
  });
});
