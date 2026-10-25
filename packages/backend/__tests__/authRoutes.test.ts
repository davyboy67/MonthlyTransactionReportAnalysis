import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createAuthRouter } from '../src/routes/authRoutes';
import { AppDataSource } from '../src/database/dataSource';
import {
  AccountDeactivatedError,
  AccountNotDeletableError,
  AuthService,
  InvalidCredentialsError,
  TooManyAttemptsError,
  UserNotFoundError,
} from '../src/services/AuthService';

jest.mock('../src/database/dataSource', () => ({
  AppDataSource: { query: jest.fn() },
}));

const TEST_SECRET = 'test-secret';

describe('Auth API Routes', () => {
  let app: express.Application;
  let mockAuthService: jest.Mocked<
    Pick<AuthService, 'login' | 'getProfile' | 'updatePayDay' | 'requestDeletion' | 'reactivate'>
  >;
  const ORIGINAL_SECRET = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    mockAuthService = {
      login: jest.fn(),
      getProfile: jest.fn(),
      updatePayDay: jest.fn(),
      requestDeletion: jest.fn(),
      reactivate: jest.fn(),
    };
    app = express();
    app.use(express.json());
    app.use('/api/v1', createAuthRouter(mockAuthService as unknown as AuthService));
    (AppDataSource.query as jest.Mock).mockResolvedValue([{ is_active: true }]);
  });

  afterAll(() => {
    process.env.JWT_SECRET = ORIGINAL_SECRET;
  });

  describe('POST /Login', () => {
    it('should return 200 with the token and user on success', async () => {
      mockAuthService.login.mockResolvedValue({
        token: 'signed.jwt',
        user: { userId: 2, firstName: 'Demo', lastName: 'User', payDay: 26, isOwner: false, canDeleteAccount: false, canEmailReports: false },
      });

      const response = await request(app)
        .post('/api/v1/Login')
        .send({ email: 'admin', password: 'admin' });

      expect(response.status).toBe(200);
      expect(response.body.token).toBe('signed.jwt');
      expect(response.body.user).toEqual({
        userId: 2,
        firstName: 'Demo',
        lastName: 'User',
        payDay: 26,
        isOwner: false,
        canDeleteAccount: false,
        canEmailReports: false,
      });
      expect(mockAuthService.login).toHaveBeenCalledWith('admin', 'admin', expect.any(String));
    });

    it('should return 400 when email is missing', async () => {
      const response = await request(app).post('/api/v1/Login').send({ password: 'admin' });

      expect(response.status).toBe(400);
      expect(mockAuthService.login).not.toHaveBeenCalled();
    });

    it('should return 400 when password is missing', async () => {
      const response = await request(app).post('/api/v1/Login').send({ email: 'admin' });

      expect(response.status).toBe(400);
      expect(mockAuthService.login).not.toHaveBeenCalled();
    });

    it('should return 401 on invalid credentials', async () => {
      mockAuthService.login.mockRejectedValue(new InvalidCredentialsError());

      const response = await request(app)
        .post('/api/v1/Login')
        .send({ email: 'admin', password: 'wrong' });

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Invalid email or password');
    });

    it('should return 429 when the IP has too many failed attempts', async () => {
      mockAuthService.login.mockRejectedValue(new TooManyAttemptsError());

      const response = await request(app)
        .post('/api/v1/Login')
        .send({ email: 'admin', password: 'wrong' });

      expect(response.status).toBe(429);
      expect(response.body.error).toBe('Too many failed attempts. Please try again later.');
    });

    it('should return 500 on an unexpected error', async () => {
      mockAuthService.login.mockRejectedValue(new Error('JWT_SECRET is not configured'));

      const response = await request(app)
        .post('/api/v1/Login')
        .send({ email: 'admin', password: 'admin' });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Internal server error');
    });
  });

  describe('GET /Me', () => {
    const token = () => jwt.sign({ userId: 2 }, TEST_SECRET, { expiresIn: '7d' });

    it('should return 401 without an Authorization header', async () => {
      const response = await request(app).get('/api/v1/Me');

      expect(response.status).toBe(401);
      expect(mockAuthService.getProfile).not.toHaveBeenCalled();
    });

    it('should return 200 with the current user profile for a valid token', async () => {
      mockAuthService.getProfile.mockResolvedValue({
        userId: 2,
        firstName: 'Demo',
        lastName: 'User',
        payDay: 26,
        isOwner: false,
        canDeleteAccount: false,
        canEmailReports: false,
      });

      const response = await request(app)
        .get('/api/v1/Me')
        .set('Authorization', `Bearer ${token()}`);

      expect(response.status).toBe(200);
      expect(response.body.user).toEqual({
        userId: 2,
        firstName: 'Demo',
        lastName: 'User',
        payDay: 26,
        isOwner: false,
        canDeleteAccount: false,
        canEmailReports: false,
      });
      expect(mockAuthService.getProfile).toHaveBeenCalledWith(2);
    });

    it('should return 404 when the user no longer exists', async () => {
      mockAuthService.getProfile.mockRejectedValue(new UserNotFoundError());

      const response = await request(app)
        .get('/api/v1/Me')
        .set('Authorization', `Bearer ${token()}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('User not found');
    });
  });

  describe('PUT /Settings', () => {
    const token = () => jwt.sign({ userId: 2 }, TEST_SECRET, { expiresIn: '7d' });

    it('should return 401 without an Authorization header', async () => {
      const response = await request(app).put('/api/v1/Settings').send({ payDay: 20 });

      expect(response.status).toBe(401);
      expect(mockAuthService.updatePayDay).not.toHaveBeenCalled();
    });

    it('should update the pay day and return the refreshed profile', async () => {
      mockAuthService.updatePayDay.mockResolvedValue({
        userId: 2,
        firstName: 'Demo',
        lastName: 'User',
        payDay: 20,
        isOwner: false,
        canDeleteAccount: false,
        canEmailReports: false,
      });

      const response = await request(app)
        .put('/api/v1/Settings')
        .set('Authorization', `Bearer ${token()}`)
        .send({ payDay: 20 });

      expect(response.status).toBe(200);
      expect(response.body.user.payDay).toBe(20);
      expect(mockAuthService.updatePayDay).toHaveBeenCalledWith(2, 20);
    });

    it('should return 400 when the pay day is out of range', async () => {
      const response = await request(app)
        .put('/api/v1/Settings')
        .set('Authorization', `Bearer ${token()}`)
        .send({ payDay: 32 });

      expect(response.status).toBe(400);
      expect(mockAuthService.updatePayDay).not.toHaveBeenCalled();
    });
  });

  describe('POST /Login (deactivated)', () => {
    it('should return 403 with the retention end date and a machine-readable code', async () => {
      const retentionEndsAt = new Date('2026-03-11T00:00:00.000Z');
      mockAuthService.login.mockRejectedValue(new AccountDeactivatedError(retentionEndsAt));

      const response = await request(app)
        .post('/api/v1/Login')
        .send({ email: 'gone@example.com', password: 'pw' });

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('ACCOUNT_DEACTIVATED');
      expect(response.body.retentionEndsAt).toBe(retentionEndsAt.toISOString());
    });

    it('should omit the code and date when no deletion was requested', async () => {
      mockAuthService.login.mockRejectedValue(new AccountDeactivatedError(null));

      const response = await request(app)
        .post('/api/v1/Login')
        .send({ email: 'disabled@example.com', password: 'pw' });

      expect(response.status).toBe(403);
      expect(response.body.code).toBeUndefined();
      expect(response.body.retentionEndsAt).toBeUndefined();
    });
  });

  describe('POST /ReactivateAccount', () => {
    it('should return 200 with a token on valid credentials', async () => {
      mockAuthService.reactivate.mockResolvedValue({
        token: 'signed.jwt',
        user: {
          userId: 5,
          firstName: 'Bob',
          lastName: 'Smith',
          payDay: 26,
          isOwner: false,
          canDeleteAccount: true,
          canEmailReports: true,
        },
      });

      const response = await request(app)
        .post('/api/v1/ReactivateAccount')
        .send({ email: 'bob@example.com', password: 'pw' });

      expect(response.status).toBe(200);
      expect(response.body.token).toBe('signed.jwt');
      expect(mockAuthService.reactivate).toHaveBeenCalledWith('bob@example.com', 'pw', expect.any(String));
    });

    it('should return 400 when the password is missing', async () => {
      const response = await request(app)
        .post('/api/v1/ReactivateAccount')
        .send({ email: 'bob@example.com' });

      expect(response.status).toBe(400);
      expect(mockAuthService.reactivate).not.toHaveBeenCalled();
    });

    it('should return 401 on invalid credentials', async () => {
      mockAuthService.reactivate.mockRejectedValue(new InvalidCredentialsError());

      const response = await request(app)
        .post('/api/v1/ReactivateAccount')
        .send({ email: 'bob@example.com', password: 'wrong' });

      expect(response.status).toBe(401);
    });

    it('should return 429 when the IP has too many failed attempts', async () => {
      mockAuthService.reactivate.mockRejectedValue(new TooManyAttemptsError());

      const response = await request(app)
        .post('/api/v1/ReactivateAccount')
        .send({ email: 'bob@example.com', password: 'wrong' });

      expect(response.status).toBe(429);
    });
  });

  describe('DELETE /Account', () => {
    const token = () => jwt.sign({ userId: 5 }, TEST_SECRET, { expiresIn: '7d' });

    it('should return 401 without an Authorization header', async () => {
      const response = await request(app).delete('/api/v1/Account');

      expect(response.status).toBe(401);
      expect(mockAuthService.requestDeletion).not.toHaveBeenCalled();
    });

    it('should return 204 and act on the token identity, not a client-supplied id', async () => {
      const response = await request(app)
        .delete('/api/v1/Account')
        .set('Authorization', `Bearer ${token()}`)
        .send({ userId: 1 });

      expect(response.status).toBe(204);
      expect(mockAuthService.requestDeletion).toHaveBeenCalledWith(5);
    });

    it('should return 403 for a protected account', async () => {
      mockAuthService.requestDeletion.mockRejectedValue(new AccountNotDeletableError());

      const response = await request(app)
        .delete('/api/v1/Account')
        .set('Authorization', `Bearer ${token()}`);

      expect(response.status).toBe(403);
    });

    it('should return 404 when the user no longer exists', async () => {
      mockAuthService.requestDeletion.mockRejectedValue(new UserNotFoundError());

      const response = await request(app)
        .delete('/api/v1/Account')
        .set('Authorization', `Bearer ${token()}`);

      expect(response.status).toBe(404);
    });
  });
});
