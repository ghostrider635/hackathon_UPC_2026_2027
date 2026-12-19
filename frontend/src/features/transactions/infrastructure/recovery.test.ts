import { beforeEach, expect, it, vi } from 'vitest';
import { AppError } from '@/core/domain';
const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/core/infrastructure/http-client', () => ({ http: () => client }));
import { HttpTransactionRepository } from './http-transaction.repository';
import type { TransferDraft } from '../domain/entities/transaction';
const draft = { accountId: 'account', beneficiaryId: 'beneficiary', amount: { amount: '10.00', currency: 'USD' }, description: null } as unknown as TransferDraft;
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
it('retains only an opaque key after timeout and reconciles before retry', async () => {
 client.post.mockRejectedValue(new AppError('TIMEOUT', 'timeout'));
 client.get.mockResolvedValue({ data: null });
 const repo = new HttpTransactionRepository();
 await expect(repo.createTransfer(draft, 'WEB-original')).rejects.toThrow('Transaction en cours');
 expect(localStorage.getItem('rawsecure.pending-operation')).toBe('WEB-original');
 await expect(new HttpTransactionRepository().createTransfer(draft, 'WEB-new')).rejects.toThrow('Transaction en cours');
 expect(client.post).toHaveBeenCalledTimes(1);
 expect(client.get).toHaveBeenLastCalledWith('/api/client/transactions/recover', { headers: { 'Idempotency-Key': 'WEB-original' } });
 expect(JSON.stringify(localStorage)).not.toContain('beneficiary');
});
