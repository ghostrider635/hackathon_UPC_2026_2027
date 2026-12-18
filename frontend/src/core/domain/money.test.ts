import { describe, expect, it } from 'vitest';
import { add, gte, moneyFromDecimal, moneyToDecimal, subtract, toUsdMinor } from './money';

describe('Money', () => {
  it('convertit les DECIMAL en unités mineures entières, sans flottant', () => {
    expect(moneyFromDecimal('8500.00', 'USD')).toEqual({ minor: 850000, currency: 'USD' });
    expect(moneyFromDecimal('0.1', 'USD').minor + moneyFromDecimal('0.2', 'USD').minor).toBe(30);
    expect(moneyFromDecimal('-12.5', 'CDF').minor).toBe(-1250);
  });

  it('refuse les montants mal formés', () => {
    expect(() => moneyFromDecimal('12.345', 'USD')).toThrow();
    expect(() => moneyFromDecimal('abc', 'USD')).toThrow();
  });

  it('effectue l’aller-retour décimal', () => {
    expect(moneyToDecimal(moneyFromDecimal('4250000.07', 'CDF'))).toBe('4250000.07');
  });

  it('interdit les opérations entre devises différentes', () => {
    const usd = moneyFromDecimal('10', 'USD');
    const cdf = moneyFromDecimal('10', 'CDF');
    expect(() => add(usd, cdf)).toThrow();
    expect(() => gte(usd, cdf)).toThrow();
    expect(subtract(usd, moneyFromDecimal('2.5', 'USD')).minor).toBe(750);
  });

  it('consolide le CDF en USD au taux de démonstration', () => {
    expect(toUsdMinor(moneyFromDecimal('2850', 'CDF'))).toBe(100);
  });
});
