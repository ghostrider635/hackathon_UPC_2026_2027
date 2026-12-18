export type StrengthLevel = 0 | 1 | 2 | 3 | 4;

export interface PasswordStrength {
  readonly score: StrengthLevel;
  readonly label: 'Très faible' | 'Faible' | 'Moyen' | 'Fort' | 'Très fort';
  readonly checks: {
    readonly length: boolean;
    readonly lower: boolean;
    readonly upper: boolean;
    readonly digit: boolean;
    readonly symbol: boolean;
  };
}

const LABELS: PasswordStrength['label'][] = ['Très faible', 'Faible', 'Moyen', 'Fort', 'Très fort'];
const COMMON = ['password', 'motdepasse', '123456', 'azerty', 'qwerty', 'rawsecure', 'kinshasa'];

export function passwordStrength(password: string): PasswordStrength {
  const checks = {
    length: password.length >= 10,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };
  let points = Object.values(checks).filter(Boolean).length;
  if (password.length >= 14) points += 1;
  if (COMMON.some((c) => password.toLowerCase().includes(c))) points -= 2;
  if (password.length < 8) points = Math.min(points, 1);
  const score = Math.max(0, Math.min(4, points - 1)) as StrengthLevel;
  return { score, label: LABELS[score] ?? 'Très faible', checks };
}

/** Politique minimale exigée à l'inscription. */
export function isAcceptablePassword(password: string): boolean {
  const s = passwordStrength(password);
  return password.length >= 10 && s.checks.digit && s.checks.lower && s.checks.upper && s.score >= 2;
}
