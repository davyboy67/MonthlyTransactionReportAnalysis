import {
  EMAIL_PATTERN,
  isValidEmail,
  isNewPasswordReady,
  PASSWORD_RULES,
  passwordProblems,
} from '../src/utils/accountRules';

describe('PASSWORD_RULES', () => {
  it('should mark every rule met for a valid password', () => {
    expect(PASSWORD_RULES.every(rule => rule.isMet('Abcdefg1'))).toBe(true);
  });

  it('should hide only the length limit until it is broken', () => {
    expect(
      PASSWORD_RULES.filter(rule => rule.hiddenUntilBroken).map(rule => rule.label)
    ).toEqual(['A shorter password']);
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
    expect(passwordProblems('Aa1' + 'x'.repeat(70))).toEqual(['A shorter password']);
  });

  it('should count bytes rather than characters', () => {
    const multiByte = 'Aa1' + 'é'.repeat(35);
    expect(multiByte.length).toBeLessThanOrEqual(72);
    expect(passwordProblems(multiByte)).toEqual(['A shorter password']);
  });
});

describe('isValidEmail', () => {
  it('should accept an address with surrounding spaces', () => {
    expect(isValidEmail('  someone@example.com ')).toBe(true);
  });

  it.each([undefined, 42, 'admin', 'a'.repeat(250) + '@example.com'])('should reject %p', email => {
    expect(isValidEmail(email)).toBe(false);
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

describe('isNewPasswordReady', () => {
  it('should accept a valid password that matches its confirmation', () => {
    expect(isNewPasswordReady('Abcdefg1', 'Abcdefg1')).toBe(true);
  });

  it('should reject a valid password that does not match', () => {
    expect(isNewPasswordReady('Abcdefg1', 'Abcdefg2')).toBe(false);
  });

  it('should reject a matching password that breaks a rule', () => {
    expect(isNewPasswordReady('abcdefg1', 'abcdefg1')).toBe(false);
  });
});
