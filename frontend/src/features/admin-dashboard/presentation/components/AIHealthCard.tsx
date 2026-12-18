import { Cpu } from 'lucide-react';
import { Card, Skeleton, cn, formatTime } from '@/core/presentation';
import { healthLevel, type HealthLevel } from '../../domain/rules/dashboard-rules';
import { useAIHealth } from '../../application/hooks/useDashboard';

const LEVEL: Record<HealthLevel, { label: string; dot: string; text: string }> = {
  up: { label: 'Opérationnel', dot: 'bg-success', text: 'text-success' },
  degraded: { label: 'Dégradé', dot: 'bg-warning', text: 'text-warning' },
  down: { label: 'Indisponible', dot: 'bg-danger', text: 'text-danger' },
  unknown: { label: 'Inconnu', dot: 'bg-neutral-500', text: 'text-muted' },
};

/** Disponibilité du moteur IA (latence, dernier contrôle). */
export function AIHealthCard() {
  const q = useAIHealth();
  if (q.isPending) return <Skeleton className="h-[120px] rounded-card" />;
  const health = q.data ?? {
    available: null,
    latencyMs: null,
    checkedAt: null,
    lastError: q.error ? 'Statut indisponible' : null,
    url: null,
  };
  const level = LEVEL[healthLevel(health)];
  return (
    <Card className="p-4" aria-live="polite">
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-gold" aria-hidden /> Moteur IA
        </span>
        <span className="flex items-center gap-1.5">
          <span className={cn('h-2 w-2 animate-pulse-dot rounded-full', level.dot)} aria-hidden />
          <span className={level.text}>{level.label}</span>
        </span>
      </div>
      <p className="num mt-2 text-2xl font-semibold">
        {health.latencyMs !== null ? `${health.latencyMs} ms` : '—'}
      </p>
      <p className="mt-1 truncate text-xs text-muted" title={health.lastError ?? undefined}>
        {health.lastError ?? `Dernier contrôle ${health.checkedAt ? formatTime(health.checkedAt) : '—'}`}
      </p>
    </Card>
  );
}
