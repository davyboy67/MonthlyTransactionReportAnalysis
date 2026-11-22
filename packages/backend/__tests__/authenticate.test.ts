import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { authenticate } from '../src/middleware/authenticate';
import { AppDataSource } from '../src/database/dataSource';

jest.mock('jsonwebtoken');
jest.mock('../src/database/dataSource', () => ({
  AppDataSource: { query: jest.fn() },
}));

const mockedJwt = jwt as jest.Mocked<typeof jwt>;

describe('authenticate middleware', () => {
  const ORIGINAL_SECRET = process.env.JWT_SECRET;
  let req: Partial<Request>;
  let res: Partial<Response>;
  let next: NextFunction;
  let statusMock: jest.Mock;
  let jsonMock: jest.Mock;

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret';
    jsonMock = jest.fn();
    statusMock = jest.fn(() => ({ json: jsonMock }));
    res = { status: statusMock as any, json: jsonMock as any };
    next = jest.fn();
    req = { header: jest.fn() };
    jest.clearAllMocks();
    (AppDataSource.query as jest.Mock).mockResolvedValue([{ is_active: true }]);
  });

  afterAll(() => {
    process.env.JWT_SECRET = ORIGINAL_SECRET;
  });

  it('should set req.userId and call next for a valid token', async () => {
    (req.header as jest.Mock).mockReturnValue('Bearer good.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({ userId: 5 });

    await authenticate(req as Request, res as Response, next);

    expect(req.userId).toBe(5);
    expect(next).toHaveBeenCalledTimes(1);
    expect(statusMock).not.toHaveBeenCalled();
  });

  it('should verify the token against JWT_SECRET', async () => {
    (req.header as jest.Mock).mockReturnValue('Bearer good.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({ userId: 5 });

    await authenticate(req as Request, res as Response, next);

    expect(mockedJwt.verify).toHaveBeenCalledWith('good.token', 'test-secret');
  });

  it('should return 500 when JWT_SECRET is not configured', async () => {
    delete process.env.JWT_SECRET;

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(500);
    expect(jsonMock).toHaveBeenCalledWith({ error: 'Server auth misconfigured' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 when the Authorization header is missing', async () => {
    (req.header as jest.Mock).mockReturnValue(undefined);

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(401);
    expect(jsonMock).toHaveBeenCalledWith({ error: 'Authentication required' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 when the header is not a Bearer token', async () => {
    (req.header as jest.Mock).mockReturnValue('Basic abc123');

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 when the token payload has a non-numeric userId', async () => {
    (req.header as jest.Mock).mockReturnValue('Bearer weird.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({ userId: 'not-a-number' });

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(401);
    expect(jsonMock).toHaveBeenCalledWith({ error: 'Invalid token' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 when token verification throws (invalid/expired)', async () => {
    (req.header as jest.Mock).mockReturnValue('Bearer expired.token');
    (mockedJwt.verify as jest.Mock).mockImplementation(() => {
      throw new Error('jwt expired');
    });

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(401);
    expect(jsonMock).toHaveBeenCalledWith({ error: 'Invalid or expired token' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 when the account is no longer active', async () => {
    (req.header as jest.Mock).mockReturnValue('Bearer good.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({ userId: 5 });
    (AppDataSource.query as jest.Mock).mockResolvedValue([{ is_active: false }]);

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
    expect(req.userId).toBeUndefined();
  });

  it('should return 401 when the account row is gone', async () => {
    (req.header as jest.Mock).mockReturnValue('Bearer good.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({ userId: 5 });
    (AppDataSource.query as jest.Mock).mockResolvedValue([]);

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 for a token issued before the password was changed', async () => {
    const changedAt = new Date('2026-11-01T10:00:00.500Z');
    (req.header as jest.Mock).mockReturnValue('Bearer old.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({
      userId: 5,
      iat: Math.floor(changedAt.getTime() / 1000) - 1,
    });
    (AppDataSource.query as jest.Mock).mockResolvedValue([
      { is_active: true, password_changed_at: changedAt },
    ]);

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
    expect(req.userId).toBeUndefined();
  });

  it('should accept a token issued in the same second as the password change', async () => {
    const changedAt = new Date('2026-11-01T10:00:00.900Z');
    (req.header as jest.Mock).mockReturnValue('Bearer new.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({
      userId: 5,
      iat: Math.floor(changedAt.getTime() / 1000),
    });
    (AppDataSource.query as jest.Mock).mockResolvedValue([
      { is_active: true, password_changed_at: changedAt },
    ]);

    await authenticate(req as Request, res as Response, next);

    expect(req.userId).toBe(5);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each([
    [true, new Date('2026-11-22T00:00:00Z')],
    [false, null],
  ])('should set req.emailVerified to %s from the account row', async (expected, verifiedAt) => {
    (req.header as jest.Mock).mockReturnValue('Bearer good.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({ userId: 5 });
    (AppDataSource.query as jest.Mock).mockResolvedValue([
      { is_active: true, email_verified_at: verifiedAt },
    ]);

    await authenticate(req as Request, res as Response, next);

    expect(req.emailVerified).toBe(expected);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('should read the verification status in the same query as the account status', async () => {
    (req.header as jest.Mock).mockReturnValue('Bearer good.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({ userId: 5 });

    await authenticate(req as Request, res as Response, next);

    expect(AppDataSource.query).toHaveBeenCalledTimes(1);
    expect((AppDataSource.query as jest.Mock).mock.calls[0][0]).toContain('email_verified_at');
  });

  it('should return 500 when the account lookup fails', async () => {
    (req.header as jest.Mock).mockReturnValue('Bearer good.token');
    (mockedJwt.verify as jest.Mock).mockReturnValue({ userId: 5 });
    (AppDataSource.query as jest.Mock).mockRejectedValue(new Error('connection lost'));

    await authenticate(req as Request, res as Response, next);

    expect(statusMock).toHaveBeenCalledWith(500);
    expect(next).not.toHaveBeenCalled();
  });
});
