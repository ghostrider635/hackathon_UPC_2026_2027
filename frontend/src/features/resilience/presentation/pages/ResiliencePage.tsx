import {
  Activity,
  CheckCircle2,
  Cpu,
  Info,
  Play,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '@/core/domain';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  StatTile,
  cn,
  formatRelative,
  toast,
} from '@/core/presentation';
import { SCENARIOS, type ScenarioId } from '@/features/demo-panel';
import {
  COMPONENT_LABELS,
  type ExerciseReport,
  type ExerciseStep,
} from '../../domain/entities/exercise';
import { useRunExercise } from '../../application/hooks/useResilience';

const stepIcon = { done: CheckCircle2, info: Info, warning: TriangleAlert };
const stepTone = { done: 'text-success', info: 'text-accent', warning: 'text-warning' };

function Steps({ steps }: { steps: readonly ExerciseStep[] }) {
  return (
    <ol className="space-y-1.5">
      {steps.map((st, i) => {
        const Icon = stepIcon[st.status];
        return (
          <li key={i} className="flex gap-2 text-xs text-fg/90">
            <Icon className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', stepTone[st.status])} aria-hidden />
            {st.label}
          </li>
        );
      })}
    </ol>
  );
}

function scoreTone(score: number): 'success' | 'warning' | 'danger' {
  if (score >= 100) return 'success';
  if (score >= 50) return 'warning';
  return 'danger';
}

function Report({ report }: { report: ExerciseReport }) {
  const { red, blue, purple, metrics, host } = report;
  const legitOk = purple.legitimateStatus === 'EXECUTED';
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Score de résilience"
          value={`${metrics.score}/100`}
          tone={scoreTone(metrics.score)}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <StatTile
          label="MTTD (détection)"
          value={metrics.mttdSeconds !== null ? `${metrics.mttdSeconds}s` : '—'}
          hint="Délai avant le 1ᵉʳ événement de sécurité"
          icon={<Timer className="h-4 w-4" />}
        />
        <StatTile
          label="MTTR (remédiation)"
          value={metrics.mttrSeconds !== null ? `${metrics.mttrSeconds}s` : '—'}
          hint="Incident ouvert → résolu"
          icon={<Activity className="h-4 w-4" />}
        />
        <StatTile
          label="Débit non autorisé"
          value={metrics.unauthorizedDebit ? 'OUI' : 'Aucun'}
          tone={metrics.unauthorizedDebit ? 'danger' : 'success'}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* RED */}
        <Card className="border-danger/30">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Swords className="h-4 w-4 text-danger" aria-hidden /> Red — attaque
              </span>
            }
            subtitle="Attaque contrôlée (services réels, sandbox)"
          />
          <CardBody className="space-y-3">
            <Steps steps={red.steps} />
            {red.transactionId && (
              <p className="num text-[11px] text-muted">Transaction : {red.transactionId}</p>
            )}
            {red.refusedByLocalControl && <Badge tone="success">Refusée par un contrôle local</Badge>}
          </CardBody>
        </Card>

        {/* BLUE */}
        <Card className="border-accent/30">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-accent" aria-hidden /> Blue — détection
              </span>
            }
            subtitle="Réponse défensive réelle (observée)"
          />
          <CardBody className="space-y-3">
            <Steps steps={blue.steps} />
            {blue.decisions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {blue.decisions.map((d, i) => (
                  <Badge key={i} tone="gold">
                    {d}
                  </Badge>
                ))}
              </div>
            )}
            {blue.events.length > 0 && (
              <ul className="space-y-1 border-t border-ink-700 pt-2 text-[11px] text-muted">
                {blue.events.slice(0, 5).map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{e.eventType}</span>
                    <span className="num shrink-0">
                      {e.ip ?? '—'} · {e.severity}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {blue.recommendations.length > 0 && (
              <div className="rounded-xl border border-ink-700 bg-ink-950 p-2.5">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-accent-soft">
                  Recommandations (revue humaine)
                </p>
                <ul className="space-y-1 text-[11px] text-fg/80">
                  {blue.recommendations.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </div>
            )}
            {blue.incidents.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {blue.incidents.map((ref) => (
                  <Link
                    key={ref}
                    to={`/admin/incidents/${encodeURIComponent(ref)}`}
                    className="text-[11px] font-semibold text-accent hover:text-accent-soft"
                  >
                    {ref}
                  </Link>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {/* PURPLE */}
        <Card className="border-gold/30">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-gold" aria-hidden /> Purple — résilience
              </span>
            }
            subtitle="Non-régression + métriques"
          />
          <CardBody className="space-y-3">
            <Steps steps={purple.steps} />
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted">Parcours légitime :</span>
              <Badge tone={legitOk ? 'success' : 'warning'}>{purple.legitimateStatus}</Badge>
            </div>
            <ul className="space-y-1 border-t border-ink-700 pt-2">
              {Object.entries(metrics.components).map(([key, ok]) => (
                <li key={key} className="flex items-center gap-2 text-[11px] text-fg/80">
                  {ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden />
                  ) : (
                    <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
                  )}
                  {COMPONENT_LABELS[key] ?? key}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      {host.available && (
        <Card>
          <CardBody className="flex flex-wrap items-center gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-accent" aria-hidden /> Hôte
            </span>
            <span>CPU : {host.cpuPercent}%</span>
            <span>RAM utilisée : {host.ramUsedPercent}%</span>
            <span>RAM libre : {host.ramAvailableMb} Mo</span>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

/** Centre SOC : exercices de cyber-résilience Red → Blue → Purple. */
export function ResiliencePage() {
  const run = useRunExercise();
  const [report, setReport] = useState<ExerciseReport | null>(null);

  const launch = (id: ScenarioId) =>
    run.mutate(id, {
      onSuccess: (r) => {
        setReport(r);
        toast.info('Exercice terminé', `Score de résilience : ${r.metrics.score}/100`);
      },
      onError: (e) => toast.error('Exercice interrompu', errorMessage(e)),
    });

  return (
    <div>
      <PageHeader
        title="Cyber-résilience"
        subtitle="Exercices Red → Blue → Purple en environnement isolé. Aucune cible externe, aucun correctif automatique."
      />

      <Card className="mb-4">
        <CardHeader title="Lancer un exercice" subtitle="Chaque exercice rejoue une attaque, observe la défense réelle, puis vérifie la non-régression." />
        <CardBody>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                disabled={run.isPending}
                onClick={() => launch(s.id)}
                className={cn(
                  'group flex items-start gap-3 rounded-xl border border-ink-700 bg-ink-950 p-3 text-left transition-colors duration-150 hover:border-gold/60 disabled:opacity-60',
                  run.variables === s.id && run.isPending && 'border-gold',
                )}
              >
                <span className="num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold text-xs font-bold text-on-gold">
                  {s.number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{s.title}</span>
                  <span className="block text-xs text-muted">{s.description}</span>
                </span>
                <Play className="mt-1 h-4 w-4 shrink-0 text-muted group-hover:text-accent" aria-hidden />
              </button>
            ))}
          </div>
        </CardBody>
      </Card>

      {run.isPending && (
        <div className="flex items-center gap-2 py-6 text-sm text-muted">
          <Activity className="h-4 w-4 animate-pulse text-accent" aria-hidden />
          Exercice en cours : attaque, observation, puis rejeu du parcours légitime…
        </div>
      )}

      {report ? (
        <section aria-live="polite">
          <p className="mb-3 text-xs text-muted">
            Scénario « {SCENARIOS.find((s) => s.id === report.scenarioId)?.title} » · lancé{' '}
            {formatRelative(new Date(report.startedAt))}
          </p>
          <Report report={report} />
        </section>
      ) : (
        !run.isPending && (
          <EmptyState
            title="Aucun exercice lancé"
            description="Choisissez un scénario ci-dessus pour dérouler la chaîne Red → Blue → Purple."
          />
        )
      )}
    </div>
  );
}
