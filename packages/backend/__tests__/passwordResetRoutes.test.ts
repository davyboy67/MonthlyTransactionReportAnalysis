import request from 'supertest';
import express from 'express';
import { QueryFailedError } from 'typeorm';
import {
  createPasswordResetRouter,
  RESET_REQUESTED_MESSAGE,
} from '../src/routes/passwordResetRoutes';
import {
  PasswordResetService,
  ResetLinkNotFoundError,
  ResetLinkUnusableError,
} from '../src/services/PasswordResetService';

describe('Password reset API Routes', () => {
  let app: express.Application;
  let mockResetService: jest.Mocked<
    Pick<PasswordResetService, 'requestReset' | 'validateReset' | 'resetPassword'>
  >;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    mockResetService = {
      requestReset: jest.fn().mockResolvedValue(undefined),
      validateReset: jest.fn().mockResolvedValue({ firstName: 'Sam' }),
      resetPassword: jest.fn().mockResolvedValue(undefined),
    };
    app = express();
    app.use(express.json());
    app.use(
      '/api/v1',
      createPasswordResetRouter(mockResetService as unknown as PasswordResetService)
    );
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  describe('POST /ForgotPassword', () => {
    it('should give the same answer whether or not the email has an account', async () => {
      const known = await request(app)
        .post('/api/v1/ForgotPassword')
        .send({ email: 'sam@example.com' });
      const unknown = await request(app)
        .post('/api/v1/ForgotPassword')
        .send({ email: 'nobody@example.com' });

      expect(known.status).toBe(200);
      expect(unknown.status).toBe(200);
      expect(known.body).toEqual({ message: RESET_REQUESTED_MESSAGE });
      expect(unknown.body).toEqual(known.body);
      expect(mockResetService.requestReset).toHaveBeenCalledWith('sam@example.com');
    });

    it.each([undefined, 'admin', 42])('should return 400 for an invalid email (%p)', async email => {
      const response = await request(app).post('/api/v1/ForgotPassword').send({ email });

      expect(response.status).toBe(400);
      expect(mockResetService.requestReset).not.toHaveBeenCalled();
    });

    it('should return 500 when the request fails unexpectedly', async () => {
      mockResetService.requestReset.mockRejectedValue(new Error('APP_URL is not configured'));

      const response = await request(app)
        .post('/api/v1/ForgotPassword')
        .send({ email: 'sam@example.com' });

      expect(response.status).toBe(500);
    });
  });

  describe('POST /ValidatePasswordReset', () => {
    it("should return the user's first name", async () => {
      const response = await request(app)
        .post('/api/v1/ValidatePasswordReset')
        .send({ token: 'abc' });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ firstName: 'Sam' });
    });

    it('should return 400 without a token', async () => {
      const response = await request(app).post('/api/v1/ValidatePasswordReset').send({});

      expect(response.status).toBe(400);
    });

    it('should return 404 for an unknown link', async () => {
      mockResetService.validateReset.mockRejectedValue(new ResetLinkNotFoundError());

      const response = await request(app)
        .post('/api/v1/ValidatePasswordReset')
        .send({ token: 'abc' });

      expect(response.status).toBe(404);
    });

    it('should return 410 with the reason for a used or expired link', async () => {
      mockResetService.validateReset.mockRejectedValue(
        new ResetLinkUnusableError('This reset link has expired')
      );

      const response = await request(app)
        .post('/api/v1/ValidatePasswordReset')
        .send({ token: 'abc' });

      expect(response.status).toBe(410);
      expect(response.body.error).toBe('This reset link has expired');
    });
  });

  describe('POST /ResetPassword', () => {
    it('should return 204 after resetting the password', async () => {
      const response = await request(app)
        .post('/api/v1/ResetPassword')
        .send({ token: 'abc', password: 'NewPassw0rd' });

      expect(response.status).toBe(204);
      expect(mockResetService.resetPassword).toHaveBeenCalledWith('abc', 'NewPassw0rd');
    });

    it.each([
      [{ password: 'NewPassw0rd' }],
      [{ token: 'abc' }],
      [{ token: 'abc', password: 'weak' }],
    ])('should return 400 for %p', async body => {
      const response = await request(app).post('/api/v1/ResetPassword').send(body);

      expect(response.status).toBe(400);
      expect(mockResetService.resetPassword).not.toHaveBeenCalled();
    });

    it('should return 404 for an unknown link', async () => {
      mockResetService.resetPassword.mockRejectedValue(new ResetLinkNotFoundError());

      const response = await request(app)
        .post('/api/v1/ResetPassword')
        .send({ token: 'abc', password: 'NewPassw0rd' });

      expect(response.status).toBe(404);
    });

    it('should not log query parameters when the database fails', async () => {
      mockResetService.resetPassword.mockRejectedValue(
        new QueryFailedError('UPDATE users', ['secret-password-hash'], new Error('connection lost'))
      );

      const response = await request(app)
        .post('/api/v1/ResetPassword')
        .send({ token: 'abc', password: 'NewPassw0rd' });

      expect(response.status).toBe(500);
      const logged = JSON.stringify(errorSpy.mock.calls);
      expect(logged).toContain('connection lost');
      expect(logged).not.toContain('secret-password-hash');
    });

    it('should return 410 for a used or expired link', async () => {
      mockResetService.resetPassword.mockRejectedValue(
        new ResetLinkUnusableError('This reset link has already been used')
      );

      const response = await request(app)
        .post('/api/v1/ResetPassword')
        .send({ token: 'abc', password: 'NewPassw0rd' });

      expect(response.status).toBe(410);
    });
  });
});
