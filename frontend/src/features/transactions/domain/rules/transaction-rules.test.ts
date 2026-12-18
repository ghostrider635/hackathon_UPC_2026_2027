import { describe, expect, it } from 'vitest';
import { moneyFromDecimal } from '@/core/domain';
import { canIntervene, outcomeOf, readableReasons, validateDebit } from './transaction-rules';

const account = { balance: moneyFromDecimal('1000', 'USD'), status: 'ACTIVE' as const };

describe('validateDebit', () => {
  it('accepte un débit couvert par le solde', () => {
    expect(validateDebit(account, moneyFromDecimal('1000', 'USD'))).toBeNull();
  });
  it('refuse un solde insuffisant', () => {
    expect(validateDebit(account, moneyFromDecimal('1000.01', 'USD'))).toMatch(/Solde insuffisant/);
  });
  it('refuse un compte restreint, même pour un petit montant', () => {
    expect(validateDebit({ ...account, status: 'RESTRICTED' }, moneyFromDecimal('1', 'USD'))).toMatch(
      /restreint/,
    );
  });
  it('refuse une devise différente et un montant nul', () => {
    expect(validateDebit(account, moneyFromDecimal('1', 'CDF'))).toMatch(/devise/);
    expect(validateDebit(account, moneyFromDecimal('0', 'USD'))).toMatch(/supérieur à zéro/);
  });
});

describe('outcomeOf', () => {
  it('indique qu’aucun débit n’a eu lieu tant que l’analyse est en attente', () => {
    const o = outcomeOf({ status: 'PENDING_ANALYSIS', aiReason: null });
    expect(o.message).toBe('Analyse en cours, votre compte n’a pas été débité.');
    expect(o.debited).toBe(false);
  });
  it('seule une opération exécutée est débitée', () => {
    expect(outcomeOf({ status: 'EXECUTED', aiReason: null }).debited).toBe(true);
    for (const status of ['SUSPENDED', 'REJECTED', 'PENDING_VERIFICATION', 'APPROVED'] as const) {
      expect(outcomeOf({ status, aiReason: null }).debited).toBe(false);
    }
  });
});

describe('règles diverses', () => {
  it('découpe le motif IA en éléments lisibles', () => {
    expect(readableReasons('montant inhabituel · Contrôle bancaire : solde insuffisant')).toEqual([
      'Montant inhabituel',
      'Contrôle bancaire : solde insuffisant',
    ]);
    expect(readableReasons(null)).toEqual([]);
  });
  it('n’autorise l’intervention admin que sur les opérations non finalisées', () => {
    expect(canIntervene({ status: 'PENDING_ANALYSIS' })).toBe(true);
    expect(canIntervene({ status: 'EXECUTED' })).toBe(false);
  });
});
