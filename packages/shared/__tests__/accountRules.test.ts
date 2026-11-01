import { EMAIL_PATTERN, PASSWORD_RULES, passwordProblems } from '../src/utils/accountRules';

describe('PASSWORD_RULES', () => {
  it('should mark every rule met for a valid password', () => {
    expect(PASSWORD_RULES.every(rule => rule.isMet('Abcdefg1'))).toBe(true);
  });

  it('should list the length limit even though an empty password meets it', () => {
    expect(PASSWORD_RULES.map(rule => rule.label)).toContain('At most 72 bytes');
    expect(passwordProblems('')).not.toContain('At most 72 bytes');
  });
});

describe('passwordProblems', () => {
  it('should accept a password that meets every rule', () => {
    expect(passwordProblems('Abcdefg1')).toEqual([]);
  });

  it.each([
    ['Abcdef1', 'At least 8 characters'],
    ['ABCDEFG1', 'A lowercase letter'],
    ['abcdefg1', 'An uppercase letter'],
    ['Abcdefgh', 'A number'],
  ])('should reject %s with "%s"', (password, problem) => {
    expect(passwordProblems(password)).toEqual([problem]);
  });

  it('should list every unmet rule for an empty password', () => {
    expect(passwordProblems('')).toEqual([
      'At least 8 characters',
      'A lowercase letter',
      'An uppercase letter',
      'A number',
    ]);
  });

  it('should accept exactly 72 bytes', () => {
    expect(passwordProblems('Aa1' + 'x'.repeat(69))).toEqual([]);
  });

  it('should reject more than 72 bytes', () => {
    expect(passwordProblems('Aa1' + 'x'.repeat(70))).toEqual(['At most 72 bytes']);
  });

  it('should count bytes rather than characters', () => {
    const multiByte = 'Aa1' + 'é'.repeat(35);
    expect(multiByte.length).toBeLessThanOrEqual(72);
    expect(passwordProblems(multiByte)).toEqual(['At most 72 bytes']);
  });
});

describe('EMAIL_PATTERN', () => {
  it.each(['someone@example.com', 'a.b+c@sub.example.co.za'])('should accept %s', email => {
    expect(EMAIL_PATTERN.test(email)).toBe(true);
  });

  it.each(['admin', 'someone@example', 'some one@example.com', '@example.com'])(
    'should reject %s',
    email => {
      expect(EMAIL_PATTERN.test(email)).toBe(false);
    }
  );
});
