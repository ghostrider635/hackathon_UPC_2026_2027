import type {
  Device,
  NotificationSeverity,
  NotificationType,
  SecurityNotification,
  SimStatus,
  UserSession,
  VerificationRequest,
} from '../entities/security';

export function notificationSeverity(type: NotificationType): NotificationSeverity {
  switch (type) {
    case 'SECURITY':
    case 'ESCALATION':
      return 'critical';
    case 'VERIFICATION':
    case 'ADMIN':
      return 'warning';
    case 'TRANSACTION':
      return 'success';
    case 'INFO':
      return 'info';
  }
}

export function unreadCount(list: readonly SecurityNotification[]): number {
  return list.filter((n) => !n.isRead).length;
}

/** Secondes restantes avant expiration (jamais négatif). */
export function remainingSeconds(expiresAt: Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
}

export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function isActionable(v: VerificationRequest, now: Date = new Date()): boolean {
  return v.status === 'PENDING' && remainingSeconds(v.expiresAt, now) > 0;
}

export function pendingVerifications(
  list: readonly VerificationRequest[],
  now: Date = new Date(),
): VerificationRequest[] {
  return list
    .filter((v) => isActionable(v, now))
    .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
}

/** Regroupe les sessions par appareil. */
export function groupDevices(sessions: readonly UserSession[]): Device[] {
  const map = new Map<
    string,
    { label: string; lastSeen: Date; countries: Set<string>; active: number; total: number; current: boolean }
  >();
  for (const s of sessions) {
    const d = map.get(s.deviceId) ?? {
      label: s.deviceLabel,
      lastSeen: s.createdAt,
      countries: new Set<string>(),
      active: 0,
      total: 0,
      current: false,
    };
    d.countries.add(s.country);
    d.total += 1;
    if (s.status === 'ACTIVE') d.active += 1;
    if (s.current) d.current = true;
    if (s.createdAt > d.lastSeen) {
      d.lastSeen = s.createdAt;
      d.label = s.deviceLabel;
    }
    map.set(s.deviceId, d);
  }
  return [...map]
    .map(([deviceId, d]) => ({
      deviceId,
      label: d.label,
      lastSeen: d.lastSeen,
      countries: [...d.countries],
      activeSessions: d.active,
      totalSessions: d.total,
      current: d.current,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeen.getTime() - a.lastSeen.getTime());
}

export function isForeignSession(s: Pick<UserSession, 'country'>, homeCountry = 'RD Congo'): boolean {
  return s.country !== homeCountry;
}

/** La protection renforcée s'applique tant que la fenêtre décidée par la banque n'est pas écoulée. */
export function isSimProtectionActive(
  s: SimStatus | null | undefined,
  now: Date = new Date(),
): s is SimStatus & { changedAt: Date; protectedUntil: Date } {
  return !!s?.changedAt && !!s.protectedUntil && s.protectedUntil.getTime() > now.getTime();
}
