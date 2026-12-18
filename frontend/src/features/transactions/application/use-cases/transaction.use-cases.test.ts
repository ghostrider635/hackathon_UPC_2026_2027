import { describe, expect, it, vi } from 'vitest';
import { AppError, moneyFromDecimal, type Page } from '@/core/domain';
import type { Transaction, TransferDraft } from '../../domain/entities/transaction';
import type {
  AdminTransactionRepository,
  TransactionRepository,
} from '../../domain/repositories/transaction.repository';
import { createTransfer, getTransactionHistory, interveneOnTransaction } from './transaction.use-cases';

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: 'TX-1',
  accountId: 'ACC-1',
  accountNumber: 'RS',
  type: 'TRANSFER',
  direction: 'DEBIT',
  amount: moneyFromDecimal('100', 'USD'),
  counterparty: 'Jonathan',
  description: null,
  channel: 'WEB',
  status: 'SUSPENDED',
  riskLevel: 'HIGH',
  aiDecision: 'SUSPEND',
  aiReason: 'test',
  incidentId: null,
  fraudConfirmed: false,
  holderName: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

function repo(): TransactionRepository & {
  createTransfer: ReturnType<typeof vi.fn>;
  list: ReturnType<typeof vi.fn>;
} {
  const page: Page<Transaction> = { items: [], total: 0, page: 1, pageSize: 10 };
  return {
    list: vi.fn().mockResolvedValue(page),
    createTransfer: vi.fn().mockResolvedValue(tx()),
    createPayment: vi.fn(),
  };
}

const source = { balance: moneyFromDecimal('500', 'USD'), status: 'ACTIVE' as const };
const draft: TransferDraft = {
  accountId: 'ACC-1',
  beneficiaryId: 'BEN-1',
  amount: moneyFromDecimal('100', 'USD'),
  description: null,
};

describe('createTransfer', () => {
  it('transmet le brouillon et la clé d’idempotence au repository', async () => {
    const r = repo();
    await createTransfer(r, source, draft, 'WEB-key-1');
    expect(r.createTransfer).toHaveBeenCalledWith(draft, 'WEB-key-1');
  });
  it('bloque localement un solde insuffisant sans appeler le serveur', async () => {
    const r = repo();
    await expect(
      createTransfer(r, source, { ...draft, amount: moneyFromDecimal('900', 'USD') }, 'k'),
    ).rejects.toBeInstanceOf(AppError);
    expect(r.createTransfer).not.toHaveBeenCalled();
  });
  it('exige un bénéficiaire', async () => {
    await expect(createTransfer(repo(), source, { ...draft, beneficiaryId: '' }, 'k')).rejects.toThrow(
      /bénéficiaire/,
    );
  });
});

describe('getTransactionHistory', () => {
  it('normalise la recherche vide', async () => {
    const r = repo();
    await getTransactionHistory(r, { page: 1, pageSize: 10, search: '   ' });
    expect(r.list).toHaveBeenCalledWith({ page: 1, pageSize: 10, search: undefined });
  });
});

describe('interveneOnTransaction', () => {
  const admin: AdminTransactionRepository = {
    list: vi.fn(),
    intervene: vi.fn().mockResolvedValue(tx({ status: 'EXECUTED' })),
  };
  it('exige un motif', async () => {
    await expect(interveneOnTransaction(admin, tx(), 'APPROVE', 'ok')).rejects.toThrow(/Motif/);
  });
  it('refuse une transaction déjà exécutée', async () => {
    await expect(
      interveneOnTransaction(admin, tx({ status: 'EXECUTED' }), 'REJECT', 'Fraude confirmée'),
    ).rejects.toThrow(/intervention/);
  });
  it('transmet la décision', async () => {
    await interveneOnTransaction(
      admin,
      tx({ status: 'PENDING_ANALYSIS' }),
      'APPROVE',
      '  Validé par téléphone  ',
    );
    expect(admin.intervene).toHaveBeenCalledWith('TX-1', 'APPROVE', 'Validé par téléphone');
  });
});
