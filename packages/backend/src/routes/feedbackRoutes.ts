import { Router, Request, Response } from 'express';
import { canSendFeedback, UserNotFoundError } from '../services/AuthService';
import {
  FeedbackLimitError,
  FeedbackSendError,
  FeedbackService,
  InvalidFeedbackError,
} from '../services/FeedbackService';

export function createFeedbackRouter(feedbackService: FeedbackService): Router {
  const router = Router();

  router.post('/SubmitFeedback', async (req: Request, res: Response) => {
    if (!canSendFeedback(req.userId)) {
      return res.status(403).json({ error: 'This account cannot send feedback' });
    }

    const message = req.body?.message;
    if (typeof message !== 'string') {
      return res.status(400).json({ error: 'message is required' });
    }

    try {
      await feedbackService.submit(req.userId, message);
      res.status(204).send();
    } catch (error) {
      if (error instanceof InvalidFeedbackError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof UserNotFoundError) {
        return res.status(404).json({ error: error.message });
      }
      if (error instanceof FeedbackLimitError) {
        return res.status(429).json({ error: error.message });
      }
      if (error instanceof FeedbackSendError) {
        return res.status(500).json({ error: error.message });
      }
      console.error('Failed to submit feedback:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
