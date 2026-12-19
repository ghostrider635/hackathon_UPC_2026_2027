import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/core/domain';

const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/core/infrastructure/http-client', () => ({ http: () => client }));

import { HttpSecurityRepository } from './http-security.repository';

beforeEach(() => vi.clearAllMocks());

describe('HttpSecurityRepository.simStatus', () => {
  it('lit le signal opérateur et le convertit', async () => {
    client.get.mockResolvedValue({
      data: {
        phone_masked: '+243 81 *** **01',
        sim_changed_at: '2026-12-19T09:00:00+00:00',
        protection_until: '2026-12-22T09:00:00+00:00',
      },
    });
    const s = await new HttpSecurityRepository().simStatus();
    expect(client.get).toHaveBeenCalledWith('/api/client/security/sim-status');
    expect(s?.phoneMasked).toBe('+243 81 *** **01');
    expect(s?.protectedUntil?.toISOString()).toBe('2026-12-22T09:00:00.000Z');
  });

  it('reste invisible (null) tant que le backend n’expose pas encore cette adresse', async () => {
    client.get.mockRejectedValue(new AppError('NOT_FOUND', 'introuvable'));
    await expect(new HttpSecurityRepository().simStatus()).resolves.toBeNull();
  });

  it('laisse remonter les autres erreurs', async () => {
    client.get.mockRejectedValue(new AppError('SERVER', 'panne'));
    await expect(new HttpSecurityRepository().simStatus()).rejects.toThrow('panne');
  });
});
