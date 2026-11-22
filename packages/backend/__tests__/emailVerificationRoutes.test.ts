import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import {
  createEmailVerificationRouter,
  EMAIL_TAKEN_SINCE_REQUEST_MESSAGE,
} from '../src/routes/emailVerificationRoutes';
import { AppDataSource } from '../src/database/dataSource';
import {
  EmailAlreadyVerifiedError,
  EmailVerificationService,
  VerificationCooldownError,
  VerificationEmailNotSentError,
  VerificationLinkNotFoundError,
  VerificationLinkUnusableError,
} from '../src/services/EmailVerificationService';
import {
  AuthService,
  EmailAlreadyRegisteredError,
  InvalidCredentialsError,
  TooManyAttemptsError,
} from '../src/services/AuthService';

jest.mock('../src/database/dataSource', () => ({
  AppDataSource: { query: jest.fn() },
}));

const TEST_SECRET = 'test-secret';

describe('Email verification API Routes', () => {
  let app: express.Application;
  let mockVerificationService: jest.Mocked<
    Pick<EmailVerificationService, 'resend' | 'validateLink' | 'confirm'>
  >;
  let mockAuthService: jest.Mocked<Pick<AuthService, 'requestEmailChange'>>;
  let errorSpy: jest.SpyInstance;
  const ORIGINAL_SECRET = process.env.JWT_SECRET;

  const token = () => jwt.sign({ userId: 5 }, TEST_SECRET);

  beforeEach(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    mockVerificationService = {
      resend: jest.fn().mockResolvedValue({ sentTo: 'sam@example.com' }),
      validateLink: jest.fn().mockResolvedValue({ firstName: 'Sam', email: 'new@example.com' }),
      confirm: jest.fn().mockResolvedValue(undefined),
    };
    mockAuthService = {
      requestEmailChange: jest.fn().mockResolvedValue({ sentTo: 'new@example.com' }),
    };
    app = express();
    app.use(express.json());
    app.use(
      '/api/v1',
      createEmailVerificationRouter(
        mockVerificationService as unknown as EmailVerificationService,
        mockAuthService as unknown as AuthService
      )
    );
    (AppDataSource.query as jest.Mock).mockResolvedValue([
      { is_active: true, password_changed_at: null, email_verified_at: null },
    ]);
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  afterAll(() => {
    process.env.JWT_SECRET = ORIGINAL_SECRET;
  });

  describe('POST /ResendVerification', () => {
    it('should send a new link for an account whose email is not confirmed yet', async () => {
      const response = await request(app)
        .post('/api/v1/ResendVerification')
        .set('Authorization', `Bearer ${token()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ sentTo: 'sam@example.com' });
      expect(mockVerificationService.resend).toHaveBeenCalledWith(5);
    });

    it('should return 401 without a token', async () => {
      const response = await request(app).post('/api/v1/ResendVerification');

      expect(response.status).toBe(401);
      expect(mockVerificationService.resend).not.toHaveBeenCalled();
    });

    it('should return 429 during the cooldown', async () => {
      mockVerificationService.resend.mockRejectedValue(new VerificationCooldownError());

      const response = await request(app)
        .post('/api/v1/ResendVerification')
        .set('Authorization', `Bearer ${token()}`);

      expect(response.status).toBe(429);
    });

    it('should return 502 when the email could not be sent', async () => {
      mockVerificationService.resend.mockRejectedValue(new VerificationEmailNotSentError());

      const response = await request(app)
        .post('/api/v1/ResendVerification')
        .set('Authorization', `Bearer ${token()}`);

      expect(response.status).toBe(502);
    });

    it('should return 400 when the email is already confirmed', async () => {
      mockVerificationService.resend.mockRejectedValue(new EmailAlreadyVerifiedError());

      const response = await request(app)
        .post('/api/v1/ResendVerification')
        .set('Authorization', `Bearer ${token()}`);

      expect(response.status).toBe(400);
    });
  });

  describe('POST /ChangeEmail', () => {
    const changeEmail = (body: object) =>
      request(app)
        .post('/api/v1/ChangeEmail')
        .set('Authorization', `Bearer ${token()}`)
        .send(body);

    it('should send a link to the new address for an unconfirmed account too', async () => {
      const response = await changeEmail({ email: 'new@example.com', password: 'Passw0rd!' });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ sentTo: 'new@example.com' });
      expect(mockAuthService.requestEmailChange).toHaveBeenCalledWith(
        5,
        'new@example.com',
        'Passw0rd!',
        expect.any(String)
      );
    });

    it('should return 403, never 401, for a wrong password', async () => {
      mockAuthService.requestEmailChange.mockRejectedValue(new InvalidCredentialsError());

      const response = await changeEmail({ email: 'new@example.com', password: 'wrong' });

      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Your current password is incorrect');
    });

    it('should return 409 for an address another account has', async () => {
      mockAuthService.requestEmailChange.mockRejectedValue(
        new EmailAlreadyRegisteredError()
      );

      const response = await changeEmail({ email: 'taken@example.com', password: 'Passw0rd!' });

      expect(response.status).toBe(409);
    });

    it('should return 429 once the address is rate-limited', async () => {
      mockAuthService.requestEmailChange.mockRejectedValue(new TooManyAttemptsError());

      const response = await changeEmail({ email: 'new@example.com', password: 'Passw0rd!' });

      expect(response.status).toBe(429);
    });

    it.each([
      ['an invalid email', { email: 'admin', password: 'Passw0rd!' }],
      ['no password', { email: 'new@example.com' }],
    ])('should return 400 for %s', async (_label, body) => {
      const response = await changeEmail(body);

      expect(response.status).toBe(400);
      expect(mockAuthService.requestEmailChange).not.toHaveBeenCalled();
    });
  });

  describe('POST /ValidateEmailVerification', () => {
    it('should return the name and address without a token header', async () => {
      const response = await request(app)
        .post('/api/v1/ValidateEmailVerification')
        .send({ token: 'abc' });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ firstName: 'Sam', email: 'new@example.com' });
      expect(mockVerificationService.validateLink).toHaveBeenCalledWith('abc');
    });

    it('should return 400 without a token', async () => {
      const response = await request(app).post('/api/v1/ValidateEmailVerification').send({});

      expect(response.status).toBe(400);
    });

    it('should return 404 for an unknown link', async () => {
      mockVerificationService.validateLink.mockRejectedValue(new VerificationLinkNotFoundError());

      const response = await request(app)
        .post('/api/v1/ValidateEmailVerification')
        .send({ token: 'abc' });

      expect(response.status).toBe(404);
    });

    it('should return 410 with the reason for a used or expired link', async () => {
      mockVerificationService.validateLink.mockRejectedValue(
        new VerificationLinkUnusableError('This confirmation link has expired')
      );

      const response = await request(app)
        .post('/api/v1/ValidateEmailVerification')
        .send({ token: 'abc' });

      expect(response.status).toBe(410);
      expect(response.body.error).toBe('This confirmation link has expired');
    });
  });

  describe('POST /ConfirmEmail', () => {
    it('should return 204 once the email is confirmed', async () => {
      const response = await request(app).post('/api/v1/ConfirmEmail').send({ token: 'abc' });

      expect(response.status).toBe(204);
      expect(mockVerificationService.confirm).toHaveBeenCalledWith('abc');
    });

    it('should return 409 with a clear message when the address was taken meanwhile', async () => {
      mockVerificationService.confirm.mockRejectedValue(new EmailAlreadyRegisteredError());

      const response = await request(app).post('/api/v1/ConfirmEmail').send({ token: 'abc' });

      expect(response.status).toBe(409);
      expect(response.body.error).toBe(EMAIL_TAKEN_SINCE_REQUEST_MESSAGE);
    });

    it('should return 404 for an unknown link', async () => {
      mockVerificationService.confirm.mockRejectedValue(new VerificationLinkNotFoundError());

      const response = await request(app).post('/api/v1/ConfirmEmail').send({ token: 'abc' });

      expect(response.status).toBe(404);
    });

    it('should return 410 for a used or expired link', async () => {
      mockVerificationService.confirm.mockRejectedValue(
        new VerificationLinkUnusableError('This confirmation link has already been used')
      );

      const response = await request(app).post('/api/v1/ConfirmEmail').send({ token: 'abc' });

      expect(response.status).toBe(410);
    });
  });
});
