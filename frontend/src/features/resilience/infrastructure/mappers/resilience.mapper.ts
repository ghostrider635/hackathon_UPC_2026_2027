import type { ExerciseReport } from '../../domain/entities/exercise';
import type { ExerciseReportDto } from '../dto/resilience.dto';

export const toExerciseReport = (d: ExerciseReportDto): ExerciseReport => ({
  scenarioId: d.scenario_id,
  startedAt: d.started_at,
  red: {
    steps: d.red_teamer.steps,
    transactionId: d.red_teamer.transaction_id ?? null,
    refusedByLocalControl: d.red_teamer.refused_by_local_control,
  },
  blue: {
    steps: d.blue_teamer.steps,
    events: d.blue_teamer.events.map((e) => ({
      id: e.id,
      eventType: e.event_type,
      ip: e.ip_address ?? null,
      severity: e.severity,
      createdAt: e.created_at,
    })),
    decisions: d.blue_teamer.decisions,
    actionsCount: d.blue_teamer.actions_count,
    actionsVerified: d.blue_teamer.actions_verified,
    incidents: d.blue_teamer.incidents,
    recommendations: d.blue_teamer.recommendations,
  },
  purple: {
    steps: d.purple_teamer.steps,
    legitimateTransactionId: d.purple_teamer.legitimate_transaction_id ?? null,
    legitimateStatus: d.purple_teamer.legitimate_status,
  },
  metrics: {
    score: d.metrics.resilience_score,
    components: d.metrics.components,
    mttdSeconds: d.metrics.mttd_seconds ?? null,
    mttrSeconds: d.metrics.mttr_seconds ?? null,
    attackStatus: d.metrics.attack_status ?? null,
    unauthorizedDebit: d.metrics.unauthorized_debit,
  },
  host: {
    available: d.host.available,
    ramUsedPercent: d.host.ram_used_percent ?? null,
    ramAvailableMb: d.host.ram_available_mb ?? null,
    cpuPercent: d.host.cpu_percent ?? null,
  },
});
