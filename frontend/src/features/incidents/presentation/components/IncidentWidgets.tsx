import { Activity, Bot, CheckCircle2, Clock, Radio, ShieldAlert, UserRound, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  AsyncContent,
  Badge,
  CardHeader,
  EmptyState,
  RiskBadge,
  SkeletonRows,
  cn,
  formatRelative,
  formatTime,
  type Tone,
} from '@/core/presentation';
import type {
  AgentDecision,
  AIDecisionEvent,
  TimelineEntry,
  TimelineTone,
} from '../../domain/entities/incident';
import { DECISION_LABELS, actionLabel, agentLabel, decisionTone } from '../../domain/rules/incident-rules';
import { useDecisionFeed } from '../../application/hooks/useIncidents';

const toneMap: Record<TimelineTone, Tone> = {
  neutral: 'neutral',
  gold: 'gold',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
};

export function DecisionBadge({ decision }: { decision: AgentDecision }) {
  return <Badge tone={toneMap[decisionTone(decision)]}>{DECISION_LABELS[decision]}</Badge>;
}

function FeedItem({ d }: { d: AIDecisionEvent }) {
  const content = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Bot className="h-4 w-4 text-gold" aria-hidden />
        <span className="text-sm font-medium">{agentLabel(d.agent)}</span>
        <DecisionBadge decision={d.decision} />
        <RiskBadge level={d.riskLevel} prefix={false} />
        <span className="num ml-auto text-xs text-muted">{formatTime(d.createdAt)}</span>
      </div>
      <p className="mt-1.5 text-sm text-neutral-300">{d.reason}</p>
      {d.recommendedActions.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Actions recommandées et résultat">
          {d.recommendedActions.map((a) => {
            const result = [...d.results].reverse().find((r) => r.actionType === a);
            const Icon = !result ? Clock : result.status === 'SUCCESS' ? CheckCircle2 : XCircle;
            return (
              <li
                key={a}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px]',
                  !result
                    ? 'border-ink-700 text-muted'
                    : result.status === 'SUCCESS'
                      ? 'border-success/30 text-success'
                      : 'border-danger/40 text-danger',
                )}
              >
                <Icon className="h-3 w-3" aria-hidden />
                {actionLabel(a)}
                <span className="sr-only">
                  {!result ? ' : en attente' : result.status === 'SUCCESS' ? ' : réussie' : ' : échouée'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
  return (
    <li className="animate-fade-in">
      {d.incidentId ? (
        <Link
          to={`/admin/incidents/${encodeURIComponent(d.incidentId)}`}
          className="block px-5 py-3.5 transition-colors hover:bg-ink-800/60"
        >
          {content}
        </Link>
      ) : (
        <div className="px-5 py-3.5">{content}</div>
      )}
    </li>
  );
}

/** Flux quasi temps réel des décisions des agents IA. */
export function IncidentFeed({ limit = 15 }: { limit?: number }) {
  const feed = useDecisionFeed(limit);
  return (
    <>
      <CardHeader
        title="Décisions des agents — en direct"
        subtitle="Actualisation toutes les 5 secondes"
        icon={<Radio className="h-4 w-4" />}
        action={
          <span className="flex items-center gap-1.5 text-xs text-gold">
            <span className="h-2 w-2 animate-pulse-dot rounded-full bg-gold" aria-hidden /> Live
          </span>
        }
      />
      <AsyncContent
        query={feed}
        loading={
          <div className="p-5">
            <SkeletonRows rows={4} />
          </div>
        }
        isEmpty={(l) => l.length === 0}
        empty={<EmptyState title="Aucune décision pour le moment" icon={<Activity className="h-5 w-5" />} />}
      >
        {(list) => (
          <ul className="max-h-[70vh] divide-y divide-ink-700 overflow-y-auto" aria-live="polite">
            {list.map((d) => (
              <FeedItem key={d.id} d={d} />
            ))}
          </ul>
        )}
      </AsyncContent>
    </>
  );
}

const kindIcon: Record<TimelineEntry['kind'], typeof Activity> = {
  EVENT: ShieldAlert,
  ANALYSIS: Bot,
  ACTION: Activity,
  VERIFICATION: Clock,
  CLIENT: UserRound,
};
const dotTone: Record<TimelineTone, string> = {
  neutral: 'border-ink-700 bg-ink-800 text-muted',
  gold: 'border-gold/50 bg-gold/10 text-gold',
  success: 'border-success/50 bg-success/10 text-success',
  warning: 'border-warning/50 bg-warning/10 text-warning',
  danger: 'border-danger/50 bg-danger/10 text-danger',
};
const KIND_LABEL: Record<TimelineEntry['kind'], string> = {
  EVENT: 'Événement',
  ANALYSIS: 'Analyse IA',
  ACTION: 'Action',
  VERIFICATION: 'Vérification',
  CLIENT: 'Client',
};

export function Timeline({ entries }: { entries: readonly TimelineEntry[] }) {
  if (entries.length === 0) return <EmptyState title="Chronologie vide" />;
  return (
    <ol className="relative space-y-5 border-l border-ink-700 pl-6" aria-label="Chronologie de l’incident">
      {entries.map((e) => {
        const Icon = kindIcon[e.kind];
        return (
          <li key={e.id} className="relative animate-fade-in">
            <span
              className={cn(
                'absolute -left-[37px] flex h-7 w-7 items-center justify-center rounded-full border',
                dotTone[e.tone],
              )}
              aria-hidden
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="font-semibold uppercase tracking-wider text-gold">{KIND_LABEL[e.kind]}</span>
              <span className="num">{formatTime(e.at)}</span>
              <span>· {formatRelative(e.at)}</span>
              {e.actor && (
                <span>
                  · {e.actor.startsWith('admin') || e.actor.includes('_') ? agentLabel(e.actor) : e.actor}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm font-medium">{e.title}</p>
            <p className="mt-0.5 text-sm text-neutral-300">{e.description}</p>
          </li>
        );
      })}
    </ol>
  );
}
