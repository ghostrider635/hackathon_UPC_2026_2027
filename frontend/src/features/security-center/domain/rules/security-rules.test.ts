import { describe, expect, it } from 'vitest';
import type { UserSession, VerificationRequest } from '../entities/security';
import {
  formatCountdown,
  groupDevices,
  isActionable,
  isSimProtectionActive,
  pendingVerifications,
  remainingSeconds,
} from './security-rules';

const now = new Date('2026-12-18T14:00:00Z');
const ver = (
  id: string,
  minutes: number,
  status: VerificationRequest['status'] = 'PENDING',
): VerificationRequest => ({
  id,
  transactionId: 'TX',
  incidentId: null,
  status,
  expiresAt: new Date(now.getTime() + minutes * 60000),
  respondedAt: null,
  createdAt: now,
  transaction: null,
});

describe('vérifications', () => {
  it('calcule le temps restant sans valeur négative', () => {
    expect(remainingSeconds(new Date(now.getTime() + 90_500), now)).toBe(90);
    expect(remainingSeconds(new Date(now.getTime() - 1000), now)).toBe(0);
    expect(formatCountdown(125)).toBe('02:05');
  });
  it('ne propose que les demandes en attente et non expirées, les plus urgentes d’abord', () => {
    const list = [ver('a', 10), ver('b', 2), ver('c', -1), ver('d', 5, 'DENIED')];
    expect(pendingVerifications(list, now).map((v) => v.id)).toEqual(['b', 'a']);
    expect(isActionable(ver('c', -1), now)).toBe(false);
  });
});

describe('groupDevices', () => {
  const s = (
    id: string,
    device: string,
    country: string,
    status: UserSession['status'],
    current = false,
  ): UserSession => ({
    id,
    ipAddress: '1.1.1.1',
    deviceId: device,
    deviceLabel: device,
    country,
    status,
    createdAt: now,
    expiresAt: now,
    revokedAt: null,
    current,
  });
  it('regroupe les sessions par appareil, l’appareil courant en premier', () => {
    const devices = groupDevices([
      s('1', 'PHONE', 'RD Congo', 'EXPIRED'),
      s('2', 'LAPTOP', 'RD Congo', 'ACTIVE', true),
      s('3', 'PHONE', 'Singapour', 'ACTIVE'),
    ]);
    expect(devices[0]?.deviceId).toBe('LAPTOP');
    const phone = devices.find((d) => d.deviceId === 'PHONE');
    expect(phone?.totalSessions).toBe(2);
    expect(phone?.activeSessions).toBe(1);
    expect(phone?.countries).toEqual(['RD Congo', 'Singapour']);
  });
});

describe('isSimProtectionActive', () => {
  const changedAt = new Date(now.getTime() - 3600_000);
  it('active pendant la fenêtre de protection', () => {
    const s = {
      phoneMasked: '+243 81 *** **01',
      changedAt,
      protectedUntil: new Date(now.getTime() + 60_000),
    };
    expect(isSimProtectionActive(s, now)).toBe(true);
  });
  it('inactive une fois la fenêtre écoulée, sans échange ou sans signal du backend', () => {
    expect(isSimProtectionActive({ phoneMasked: null, changedAt, protectedUntil: now }, now)).toBe(false);
    expect(isSimProtectionActive({ phoneMasked: null, changedAt: null, protectedUntil: null }, now)).toBe(
      false,
    );
    expect(isSimProtectionActive(null, now)).toBe(false);
  });
});
