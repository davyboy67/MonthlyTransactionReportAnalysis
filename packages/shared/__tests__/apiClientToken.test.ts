describe('apiClient token storage', () => {
  const TOKEN_KEY = 'authToken';
  let stored: Map<string, string>;

  function loadClientWithStoredToken(token: string) {
    stored.set(TOKEN_KEY, token);
    jest.resetModules();
    return (require('../src/services/apiClient') as typeof import('../src/services/apiClient'))
      .apiClient;
  }

  beforeEach(() => {
    stored = new Map();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    };
  });

  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it("should remove this tab's stored token on logout", () => {
    const client = loadClientWithStoredToken('this-tab');

    client.logout();

    expect(stored.has(TOKEN_KEY)).toBe(false);
    expect(client.isAuthenticated()).toBe(false);
  });

  it('should keep a token stored by a newer login in another tab', () => {
    const client = loadClientWithStoredToken('stale-tab');
    stored.set(TOKEN_KEY, 'newer-login');

    client.logout();

    expect(stored.get(TOKEN_KEY)).toBe('newer-login');
    expect(client.isAuthenticated()).toBe(false);
  });
});
