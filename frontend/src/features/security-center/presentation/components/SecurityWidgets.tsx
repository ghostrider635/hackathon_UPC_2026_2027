import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Info,
  MonitorSmartphone,
  ShieldAlert,
  ShieldQuestion,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  StatusBadge,
  cn,
  formatDateTime,
  formatRelative,
} from '@/core/presentation';
import type { NotificationSeverity, SecurityNotification, UserSession } from '../../domain/entities/security';
import {
  groupDevices,
  isForeignSession,
  notificationSeverity,
  isSimProtectionActive,
  pendingVerifications,
  unreadCount,
} from '../../domain/rules/security-rules';
import {
  useMarkRead,
  useNotifications,
  useRevokeSession,
  useSimStatus,
  useSystemStatus,
  useVerifications,
} from '../../application/hooks/useSecurity';

const severityIcon: Record<NotificationSeverity, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: ShieldQuestion,
  critical: ShieldAlert,
};
const severityTone: Record<NotificationSeverity, string> = {
  info: 'text-accent',
  success: 'text-success',
  warning: 'text-warning',
  critical: 'text-danger',
};

export function NotificationList({ items }: { items: readonly SecurityNotification[] }) {
  const markRead = useMarkRead();
  if (items.length === 0)
    return <EmptyState title="Aucune notification" icon={<Bell className="h-5 w-5" />} />;
  return (
    <ul className="divide-y divide-ink-700">
      {items.map((n) => {
        const sev = notificationSeverity(n.type);
        const Icon = severityIcon[sev];
        return (
          <li
            key={n.id}
            className={cn('flex gap-3 px-5 py-4 transition-colors', !n.isRead && 'bg-gold/[0.03]')}
          >
            <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', severityTone[sev])} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {n.title}
                {!n.isRead && <Badge tone="gold">Nouveau</Badge>}
              </p>
              <p className="mt-0.5 text-sm text-fg/80">{n.message}</p>
              <p className="mt-1 text-xs text-muted">{formatRelative(n.createdAt)}</p>
            </div>
            {!n.isRead && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => markRead.mutate(n.id)}
                aria-label={`Marquer « ${n.title} » comme lue`}
              >
                Lu
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function NotificationBell({ to }: { to: string }) {
  const q = useNotifications();
  const count = q.data ? unreadCount(q.data) : 0;
  return (
    <Link
      to={to}
      className="relative rounded-xl p-2 text-muted transition-colors hover:bg-ink-800 hover:text-accent"
      aria-label={`Notifications${count ? ` : ${count} non lues` : ''}`}
    >
      {count ? <BellRing className="h-5 w-5 text-accent" /> : <Bell className="h-5 w-5" />}
      {count > 0 && (
        <span className="num absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-on-gold">
          {count}
        </span>
      )}
    </Link>
  );
}

export function SessionList({ sessions }: { sessions: readonly UserSession[] }) {
  const revoke = useRevokeSession();
  const [target, setTarget] = useState<UserSession | null>(null);
  return (
    <>
      <ul className="divide-y divide-ink-700">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <MonitorSmartphone
              className={cn('h-5 w-5 shrink-0', s.current ? 'text-accent' : 'text-muted')}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {s.deviceLabel}
                {s.current && <Badge tone="gold">Cet appareil</Badge>}
                {isForeignSession(s) && <Badge tone="danger">{s.country}</Badge>}
              </p>
              <p className="num text-xs text-muted">
                {s.ipAddress} · {s.country} · ouverte {formatRelative(s.createdAt)}
              </p>
            </div>
            <StatusBadge status={s.status} />
            {s.status === 'ACTIVE' && !s.current && (
              <Button variant="danger" size="sm" onClick={() => setTarget(s)}>
                Révoquer
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={target !== null}
        title="Révoquer la session"
        tone="danger"
        confirmLabel="Révoquer"
        loading={revoke.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={() => target && revoke.mutate(target, { onSuccess: () => setTarget(null) })}
      >
        <p className="text-sm text-fg/80">
          L’appareil « {target?.deviceLabel} » sera immédiatement déconnecté.
        </p>
      </ConfirmDialog>
    </>
  );
}

export function DeviceList({ sessions }: { sessions: readonly UserSession[] }) {
  const devices = groupDevices(sessions);
  return (
    <ul className="grid gap-3 p-5 sm:grid-cols-2">
      {devices.map((d) => (
        <li
          key={d.deviceId}
          className={cn(
            'rounded-xl border p-4',
            d.current ? 'border-gold/40 bg-gold/5' : 'border-ink-700 bg-ink-950',
          )}
        >
          <p className="flex items-center gap-2 text-sm font-medium">
            <MonitorSmartphone className="h-4 w-4 text-accent" aria-hidden /> {d.label}
          </p>
          <p className="mt-1 text-xs text-muted">
            Vu {formatRelative(d.lastSeen)} · {d.countries.join(', ')}
          </p>
          <p className="mt-1 text-xs text-muted">
            {d.activeSessions} session(s) active(s) sur {d.totalSessions}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Bandeau clair lorsque le moteur IA est indisponible (section 11). */
export function AIStatusBanner() {
  const status = useSystemStatus();
  if (!status.data || status.data.aiAvailable !== false) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-3 border-b border-warning/40 bg-warning/10 px-4 py-2.5 text-sm text-fg/90 sm:px-6"
    >
      <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
      <p>
        <span className="font-semibold text-warning">Analyse de sécurité temporairement ralentie.</span> Les
        nouvelles opérations sont placées en attente d’analyse : votre compte n’est pas débité tant que
        l’analyse n’a pas abouti.
      </p>
    </div>
  );
}

/**
 * Alerte d'échange de carte SIM : arnaque très répandue en RDC où le fraudeur obtient un duplicata
 * de la SIM pour recevoir les SMS et codes du client. Invisible si le backend ne fournit pas le signal.
 */
export function SimSwapBanner() {
  const q = useSimStatus();
  const sim = q.data;
  if (!isSimProtectionActive(sim)) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-3 border-b border-danger/40 bg-danger/10 px-4 py-3 text-sm text-fg/90 sm:px-6"
    >
      <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <p>
          <span className="font-semibold text-danger">Changement de carte SIM détecté</span> sur votre numéro
          {sim.phoneMasked ? (
            <span className="num"> {sim.phoneMasked}</span>
          ) : null} ({formatRelative(sim.changedAt)}).
        </p>
        <p>
          Par précaution, vos opérations sont surveillées de près jusqu’au{' '}
          <span className="num font-medium">{formatDateTime(sim.protectedUntil)}</span> et peuvent vous être
          soumises pour confirmation.{' '}
          <strong className="text-fg">
            Si vous n’avez pas changé de SIM, contactez votre agence immédiatement
          </strong>{' '}
          : quelqu’un essaie peut-être de recevoir vos codes de confirmation.
        </p>
      </div>
      <Link to="/app/security" className="shrink-0 text-xs font-semibold text-accent hover:text-accent-soft">
        Mes appareils →
      </Link>
    </div>
  );
}

export function PendingVerificationsBanner() {
  const q = useVerifications();
  const pending = q.data ? pendingVerifications(q.data) : [];
  if (pending.length === 0) return null;
  return (
    <Link
      to="/app/security"
      className="flex items-center gap-3 rounded-card border border-gold/50 bg-gold/10 p-4 transition-colors hover:bg-gold/15"
    >
      <AlertTriangle className="h-6 w-6 shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-fg">
          {pending.length} opération{pending.length > 1 ? 's' : ''} à vérifier
        </p>
        <p className="text-xs text-accent-soft">
          Confirmez ou contestez avant expiration ({formatDateTime(pending[0]?.expiresAt ?? new Date())}).
        </p>
      </div>
      <span className="text-sm font-semibold text-accent">Vérifier →</span>
    </Link>
  );
}
