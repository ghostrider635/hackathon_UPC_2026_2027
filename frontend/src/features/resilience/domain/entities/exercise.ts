import type { ScenarioId } from '@/features/demo-panel';

export interface ExerciseStep {
  readonly label: string;
  readonly status: 'done' | 'info' | 'warning';
}

export interface SecurityEventRow {
  readonly id: string;
  readonly eventType: string;
  readonly ip: string | null;
  readonly severity: string;
  readonly createdAt: string;
}

export interface RedPhase {
  readonly steps: readonly ExerciseStep[];
  readonly transactionId: string | null;
  readonly refusedByLocalControl: boolean;
}

export interface BluePhase {
  readonly steps: readonly ExerciseStep[];
  readonly events: readonly SecurityEventRow[];
  readonly decisions: readonly string[];
  readonly actionsCount: number;
  readonly actionsVerified: number;
  readonly incidents: readonly string[];
  readonly recommendations: readonly string[];
}

export interface PurplePhase {
  readonly steps: readonly ExerciseStep[];
  readonly legitimateTransactionId: string | null;
  readonly legitimateStatus: string;
}

export interface ResilienceMetrics {
  readonly score: number;
  readonly components: Readonly<Record<string, boolean>>;
  readonly mttdSeconds: number | null;
  readonly mttrSeconds: number | null;
  readonly attackStatus: string | null;
  readonly unauthorizedDebit: boolean;
}

export interface HostMetrics {
  readonly available: boolean;
  readonly ramUsedPercent: number | null;
  readonly ramAvailableMb: number | null;
  readonly cpuPercent: number | null;
}

export interface ExerciseReport {
  readonly scenarioId: ScenarioId;
  readonly startedAt: string;
  readonly red: RedPhase;
  readonly blue: BluePhase;
  readonly purple: PurplePhase;
  readonly metrics: ResilienceMetrics;
  readonly host: HostMetrics;
}

/** Libellé lisible d'un composant du score de résilience. */
export const COMPONENT_LABELS: Record<string, string> = {
  flux_legitime_intact: 'Flux légitime intact',
  attaque_detectee_ou_bloquee: 'Attaque détectée ou bloquée',
  aucun_debit_non_autorise: 'Aucun débit non autorisé',
  aucune_fausse_alerte_critique: 'Aucune fausse alerte critique',
};
