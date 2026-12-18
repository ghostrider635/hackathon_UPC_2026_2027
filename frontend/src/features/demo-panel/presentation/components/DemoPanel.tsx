import {
  CheckCircle2,
  ChevronRight,
  FlaskConical,
  Info,
  Play,
  RotateCcw,
  TriangleAlert,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '@/core/domain';
import { Button, ConfirmDialog, cn, toast } from '@/core/presentation';
import { SCENARIOS, type ScenarioId, type ScenarioResult } from '../../domain/entities/scenario';
import { useAiAvailability, useResetDemo, useRunScenario } from '../../application/hooks/useDemo';

const stepIcon = { done: CheckCircle2, info: Info, warning: TriangleAlert };
const stepTone = { done: 'text-success', info: 'text-gold', warning: 'text-warning' };

/** Volet repliable des scénarios de démonstration (VITE_DEMO_MODE=true). */
export function DemoPanel({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const run = useRunScenario();
  const ai = useAiAvailability();
  const reset = useResetDemo();
  const [aiUp, setAiUp] = useState(true);

  const launch = (id: ScenarioId) =>
    run.mutate(id, {
      onSuccess: (r) => {
        setResult(r);
        toast.info(
          `Scénario ${SCENARIOS.find((s) => s.id === id)?.number ?? ''} exécuté`,
          'Les écrans se mettent à jour en direct.',
        );
      },
      onError: (e) => toast.error('Scénario interrompu', errorMessage(e)),
    });

  return (
    <>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="demo-panel"
        className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full border border-gold/60 bg-ink-900 px-4 py-2.5 text-sm font-semibold text-gold shadow-card transition-colors hover:bg-ink-800 lg:bottom-5"
      >
        <FlaskConical className="h-4 w-4" aria-hidden /> Démo
      </button>
      {open && (
        <aside
          id="demo-panel"
          aria-label="Scénarios de démonstration"
          className="fixed inset-x-2 bottom-36 top-16 z-40 flex animate-fade-in flex-col overflow-hidden rounded-2xl border border-ink-700 bg-ink-900 shadow-card sm:inset-x-auto sm:right-4 sm:w-[400px] lg:bottom-20"
        >
          <header className="flex items-center justify-between border-b border-ink-700 px-4 py-3">
            <div>
              <p className="text-sm font-semibold">Scénarios de démonstration</p>
              <p className="text-xs text-muted">Données fictives · environnement isolé</p>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-muted hover:text-white"
              aria-label="Fermer le panneau"
            >
              <X className="h-5 w-5" />
            </button>
          </header>
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                disabled={run.isPending}
                onClick={() => launch(s.id)}
                className={cn(
                  'group flex w-full items-start gap-3 rounded-xl border border-ink-700 bg-ink-950 p-3 text-left transition-colors duration-150 hover:border-gold/60 disabled:opacity-60',
                  run.variables === s.id && run.isPending && 'border-gold',
                )}
              >
                <span className="num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold text-xs font-bold text-ink-950">
                  {s.number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{s.title}</span>
                  <span className="block text-xs text-muted">{s.description}</span>
                  <span className="mt-1 block text-[11px] text-gold-soft">{s.expected}</span>
                </span>
                <Play className="mt-1 h-4 w-4 shrink-0 text-muted group-hover:text-gold" aria-hidden />
              </button>
            ))}

            {result && (
              <section className="rounded-xl border border-gold/40 bg-gold/5 p-3" aria-live="polite">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gold">Déroulé</p>
                <ol className="space-y-1.5">
                  {result.steps.map((st, i) => {
                    const Icon = stepIcon[st.status];
                    return (
                      <li key={i} className="flex gap-2 text-xs text-neutral-200">
                        <Icon
                          className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', stepTone[st.status])}
                          aria-hidden
                        />
                        {st.label}
                      </li>
                    );
                  })}
                </ol>
                {isAdmin && result.incidentId && (
                  <Link
                    to={`/admin/incidents/${encodeURIComponent(result.incidentId)}`}
                    onClick={() => setOpen(false)}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-gold hover:text-gold-soft"
                  >
                    Suivre l’incident {result.incidentId} <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </section>
            )}
          </div>
          <footer className="grid grid-cols-2 gap-2 border-t border-ink-700 p-3">
            <Button
              variant="secondary"
              size="sm"
              loading={ai.isPending}
              icon={aiUp ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
              onClick={() =>
                ai.mutate(!aiUp, {
                  onSuccess: (v) => {
                    setAiUp(v);
                    toast.info(
                      v ? 'Moteur IA rétabli' : 'Moteur IA coupé',
                      v
                        ? 'Les analyses en attente sont relancées.'
                        : 'Les nouvelles opérations passent en attente d’analyse.',
                    );
                  },
                })
              }
            >
              {aiUp ? 'Couper l’IA' : 'Rétablir l’IA'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => setConfirmReset(true)}
            >
              Réinitialiser
            </Button>
          </footer>
        </aside>
      )}
      <ConfirmDialog
        open={confirmReset}
        title="Réinitialiser la démonstration"
        tone="danger"
        confirmLabel="Réinitialiser"
        loading={reset.isPending}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() =>
          reset.mutate(undefined, {
            onSuccess: () => {
              setConfirmReset(false);
              setResult(null);
              setAiUp(true);
            },
          })
        }
      >
        <p className="text-sm text-neutral-300">
          Toutes les données de démonstration reviennent à leur état initial et vous serez déconnecté.
        </p>
      </ConfirmDialog>
    </>
  );
}
