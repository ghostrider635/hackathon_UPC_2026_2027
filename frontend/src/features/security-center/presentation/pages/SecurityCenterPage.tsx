import { CheckCheck, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import {
  AsyncContent,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  SkeletonRows,
  cn,
} from '@/core/presentation';
import { pendingVerifications, unreadCount } from '../../domain/rules/security-rules';
import {
  useMarkRead,
  useNotifications,
  useSessions,
  useVerifications,
} from '../../application/hooks/useSecurity';
import { DeviceList, NotificationList, SessionList } from '../components/SecurityWidgets';
import { VerificationCard } from '../components/VerificationCard';

type Tab = 'verifications' | 'notifications' | 'sessions';
const TABS: { id: Tab; label: string }[] = [
  { id: 'verifications', label: 'Vérifications' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'sessions', label: 'Sessions & appareils' },
];
const loading = (
  <div className="p-5">
    <SkeletonRows rows={3} />
  </div>
);

export function SecurityCenterPage() {
  const [tab, setTab] = useState<Tab>('verifications');
  const verifications = useVerifications();
  const notifications = useNotifications();
  const sessions = useSessions();
  const markRead = useMarkRead();
  const pendingCount = verifications.data ? pendingVerifications(verifications.data).length : 0;
  const unread = notifications.data ? unreadCount(notifications.data) : 0;
  const counts: Record<Tab, number> = { verifications: pendingCount, notifications: unread, sessions: 0 };

  return (
    <>
      <PageHeader
        title="Centre de sécurité"
        subtitle="Vérifications, alertes et appareils connectés à votre espace."
      />
      <div
        role="tablist"
        aria-label="Sections du centre de sécurité"
        className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-ink-700 bg-ink-900 p-1"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors duration-150',
              tab === t.id ? 'bg-gold font-semibold text-ink-950' : 'text-muted hover:text-white',
            )}
          >
            {t.label}
            {counts[t.id] > 0 && (
              <span
                className={cn(
                  'num rounded-full px-1.5 text-[11px] font-bold',
                  tab === t.id ? 'bg-ink-950 text-gold' : 'bg-gold text-ink-950',
                )}
              >
                {counts[t.id]}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'verifications' && (
        <AsyncContent
          query={verifications}
          loading={loading}
          isEmpty={(l) => l.length === 0}
          empty={
            <Card>
              <EmptyState
                title="Aucune vérification"
                description="Lorsque nos agents détectent une opération inhabituelle, elle apparaît ici pour confirmation."
                icon={<ShieldCheck className="h-5 w-5" />}
              />
            </Card>
          }
        >
          {(list) => (
            <div className="grid gap-4 lg:grid-cols-2">
              {[
                ...pendingVerifications(list),
                ...list.filter((v) => !pendingVerifications(list).includes(v)),
              ].map((v) => (
                <VerificationCard key={v.id} request={v} />
              ))}
            </div>
          )}
        </AsyncContent>
      )}

      {tab === 'notifications' && (
        <Card>
          <CardHeader
            title="Notifications de sécurité"
            action={
              unread > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<CheckCheck className="h-4 w-4" />}
                  onClick={() => markRead.mutate('all')}
                >
                  Tout marquer comme lu
                </Button>
              )
            }
          />
          <AsyncContent query={notifications} loading={loading}>
            {(list) => <NotificationList items={list} />}
          </AsyncContent>
        </Card>
      )}

      {tab === 'sessions' && (
        <div className="space-y-4">
          <Card>
            <CardHeader title="Appareils" subtitle="Regroupés à partir de vos sessions" />
            <AsyncContent query={sessions} loading={loading}>
              {(list) => <DeviceList sessions={list} />}
            </AsyncContent>
          </Card>
          <Card>
            <CardHeader title="Sessions" subtitle="Révoquez toute session que vous ne reconnaissez pas" />
            <AsyncContent query={sessions} loading={loading} isEmpty={(l) => l.length === 0}>
              {(list) => <SessionList sessions={list} />}
            </AsyncContent>
          </Card>
        </div>
      )}
    </>
  );
}
