import { toApiError } from '../src/services/apiClient';

describe('toApiError', () => {
  it('should flatten the status and the response body', () => {
    const err = {
      response: {
        status: 403,
        data: { error: 'Deactivated', code: 'ACCOUNT_DEACTIVATED', retentionEndsAt: '2026-12-01' },
      },
    };

    expect(toApiError(err)).toEqual({
      status: 403,
      error: 'Deactivated',
      code: 'ACCOUNT_DEACTIVATED',
      retentionEndsAt: '2026-12-01',
    });
  });

  it.each([
    ['a network error with no response', new Error('Network Error')],
    ['a thrown non-object', 'boom'],
    ['undefined', undefined],
  ])('should return an empty error for %s', (_label, err) => {
    expect(toApiError(err)).toEqual({ status: undefined });
  });
});
