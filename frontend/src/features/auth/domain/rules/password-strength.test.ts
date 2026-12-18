import { describe, expect, it } from 'vitest';
import { isAcceptablePassword, passwordStrength } from './password-strength';

describe('passwordStrength', () => {
  it('note faiblement les mots de passe courts ou courants', () => {
    expect(passwordStrength('abc').score).toBeLessThanOrEqual(1);
    expect(passwordStrength('Kinshasa2026!').score).toBeLessThan(
      passwordStrength('Mb@ndaka-Fleuve-77').score,
    );
  });
  it('applique la politique minimale', () => {
    expect(isAcceptablePassword('Fleuve-Congo-2026')).toBe(true);
    expect(isAcceptablePassword('fleuvecongo2026')).toBe(false);
    expect(isAcceptablePassword('Court1')).toBe(false);
  });
});
