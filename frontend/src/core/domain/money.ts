/**
 * Montants monétaires en unités mineures entières (centimes) : jamais de flottant pour l'argent.
 * Le backend transmet des DECIMAL sous forme de chaînes ("8500.00").
 */
export const CURRENCIES = ['USD', 'CDF'] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface Money {
  readonly minor: number;
  readonly currency: Currency;
}

const DECIMAL_RE = /^-?\d+(\.\d{1,2})?$/;

export function moneyFromDecimal(value: string | number, currency: Currency): Money {
  const str = typeof value === 'number' ? value.toFixed(2) : value.trim();
  if (!DECIMAL_RE.test(str)) {
    throw new RangeError(`Montant invalide : ${str}`);
  }
  const negative = str.startsWith('-');
  const [intPart = '0', decPart = ''] = str.replace('-', '').split('.');
  const minor = Number(intPart) * 100 + Number(decPart.padEnd(2, '0'));
  return { minor: negative ? -minor : minor, currency };
}

export function moneyToDecimal(m: Money): string {
  const sign = m.minor < 0 ? '-' : '';
  const abs = Math.abs(m.minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function money(minor: number, currency: Currency): Money {
  if (!Number.isInteger(minor)) throw new RangeError('Les unités mineures doivent être entières');
  return { minor, currency };
}

export function toMajor(m: Money): number {
  return m.minor / 100;
}

export function isPositive(m: Money): boolean {
  return m.minor > 0;
}

export function sameCurrency(a: Money, b: Money): boolean {
  return a.currency === b.currency;
}

export function gte(a: Money, b: Money): boolean {
  if (!sameCurrency(a, b)) throw new Error('Comparaison de devises différentes');
  return a.minor >= b.minor;
}

export function add(a: Money, b: Money): Money {
  if (!sameCurrency(a, b)) throw new Error('Addition de devises différentes');
  return { minor: a.minor + b.minor, currency: a.currency };
}

export function subtract(a: Money, b: Money): Money {
  if (!sameCurrency(a, b)) throw new Error('Soustraction de devises différentes');
  return { minor: a.minor - b.minor, currency: a.currency };
}

/** Taux indicatif de démonstration (fonds protégés consolidés en USD). */
export const DEMO_CDF_PER_USD = 2850;

export function toUsdMinor(m: Money): number {
  return m.currency === 'USD' ? m.minor : Math.round(m.minor / DEMO_CDF_PER_USD);
}
