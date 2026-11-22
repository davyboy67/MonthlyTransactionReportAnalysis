import request from 'supertest';
import express, { Router } from 'express';
import jwt from 'jsonwebtoken';
import { mountApi } from '../src/routes/mountApi';
import { createAuthRouter } from '../src/routes/authRoutes';
import { createEmailVerificationRouter } from '../src/routes/emailVerificationRoutes';
import { AppDataSource } from '../src/database/dataSource';
import { AuthService } from '../src/services/AuthService';
import { EmailVerificationService } from '../src/services/EmailVerificationService';

jest.mock('../src/database/dataSource', () => ({
  AppDataSource: { query: jest.fn() },
}));

const TEST_SECRET = 'test-secret';

describe('mountApi', () => {
  let app: express.Application;
  const ORIGINAL_SECRET = process.env.JWT_SECRET;

  const token = () => jwt.sign({ userId: 5 }, TEST_SECRET);

  const accountRow = (emailVerifiedAt: Date | null) => [
    { is_active: true, password_changed_at: null, email_verified_at: emailVerifiedAt },
  ];

  beforeEach(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    const authService = {
      getProfile: jest.fn().mockResolvedValue({ userId: 5, emailVerified: false }),
      requestDeletion: jest.fn().mockResolvedValue(undefined),
      requestEmailChange: jest.fn().mockResolvedValue({ sentTo: 'new@example.com' }),
    } as unknown as AuthService;
    const verificationService = {
      resend: jest.fn().mockResolvedValue({ sentTo: 'sam@example.com' }),
    } as unknown as EmailVerificationService;
    const dataRouter = Router();
    dataRouter.get('/GetCategories', (_req, res) => {
      res.json(['Groceries']);
    });

    app = express();
    app.use(express.json());
    mountApi(
      app,
      [createAuthRouter(authService), createEmailVerificationRouter(verificationService, authService)],
      [dataRouter]
    );
    (AppDataSource.query as jest.Mock).mockResolvedValue(accountRow(null));
  });

  afterAll(() => {
    process.env.JWT_SECRET = ORIGINAL_SECRET;
  });

  const asUser = (test: request.Test) => test.set('Authorization', `Bearer ${token()}`);

  it.each(['/api/v1', '/prod/api/v1'])(
    'should refuse data to an unconfirmed account under %s with 403, never 401',
    async prefix => {
      const response = await asUser(request(app).get(`${prefix}/GetCategories`));

      expect(response.status).toBe(403);
      expect(response.body.code).toBe('EMAIL_NOT_VERIFIED');
    }
  );

  it('should serve data to a confirmed account', async () => {
    (AppDataSource.query as jest.Mock).mockResolvedValue(
      accountRow(new Date('2026-11-22T00:00:00Z'))
    );

    const response = await asUser(request(app).get('/api/v1/GetCategories'));

    expect(response.status).toBe(200);
    expect(response.body).toEqual(['Groceries']);
  });

  it('should answer 401 for a data request without a token', async () => {
    const response = await request(app).get('/api/v1/GetCategories');

    expect(response.status).toBe(401);
  });

  it.each([
    ['load its profile', 'get', '/Me', 200],
    ['delete itself', 'delete', '/Account', 204],
    ['ask for another link', 'post', '/ResendVerification', 200],
    ['change its email', 'post', '/ChangeEmail', 200],
  ] as const)('should let an unconfirmed account %s', async (_label, method, path, status) => {
    const response = await asUser(
      request(app)
        [method](`/api/v1${path}`)
        .send({ email: 'new@example.com', password: 'Passw0rd!' })
    );

    expect(response.status).toBe(status);
  });
});
