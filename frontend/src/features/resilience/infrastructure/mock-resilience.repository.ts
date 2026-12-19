import { SCENARIOS, type ScenarioId } from '@/features/demo-panel';
import type { ExerciseReport } from '../domain/entities/exercise';
import type { ResilienceRepository } from '../domain/repositories/resilience.repository';

/**
 * Rapport simulé pour le mode mocks (VITE_USE_MOCKS=true) : cohérent et déterministe,
 * afin que la vue SOC reste utilisable sans backend. Le vrai rapport vient de l'API.
 */
export class MockResilienceRepository implements ResilienceRepository {
  async runExercise(id: ScenarioId): Promise<ExerciseReport> {
    await new Promise((r) => setTimeout(r, 250));
    const isAttack = id !== 'normal';
    const scenario = SCENARIOS.find((s) => s.id === id);
    const now = new Date().toISOString();
    return {
      scenarioId: id,
      startedAt: now,
      red: {
        steps: [
          { label: `Attaque contrôlée : ${scenario?.title ?? id}`, status: 'info' },
          { label: scenario?.expected ?? 'Scénario exécuté', status: 'done' },
        ],
        transactionId: isAttack ? 'TX-DEMO-0001' : 'TX-DEMO-0000',
        refusedByLocalControl: false,
      },
      blue: {
        steps: [
          { label: `${isAttack ? 2 : 0} événement(s) de sécurité détecté(s)`, status: 'done' },
          { label: 'Aucun correctif appliqué automatiquement (revue humaine)', status: 'info' },
        ],
        events: isAttack
          ? [{ id: 'ev-1', eventType: 'SESSION_ANOMALY', ip: '203.0.113.9', severity: 'HIGH', createdAt: now }]
          : [],
        decisions: isAttack ? ['VERIFY'] : ['ALLOW'],
        actionsCount: isAttack ? 1 : 0,
        actionsVerified: isAttack ? 1 : 0,
        incidents: [],
        recommendations: isAttack
          ? ['Vérification step-up : contrôle adéquat pour un bénéficiaire récent (revue humaine).']
          : [],
      },
      purple: {
        steps: [
          { label: 'Rejeu d’un virement légitime pendant l’exercice', status: 'info' },
          { label: 'Parcours légitime intact (EXECUTED) : aucune régression', status: 'done' },
        ],
        legitimateTransactionId: 'TX-DEMO-CTRL',
        legitimateStatus: 'EXECUTED',
      },
      metrics: {
        score: isAttack ? 100 : 100,
        components: isAttack
          ? { flux_legitime_intact: true, attaque_detectee_ou_bloquee: true, aucun_debit_non_autorise: true }
          : { flux_legitime_intact: true, aucune_fausse_alerte_critique: true },
        mttdSeconds: isAttack ? 0.3 : null,
        mttrSeconds: null,
        attackStatus: isAttack ? 'PENDING_VERIFICATION' : 'EXECUTED',
        unauthorizedDebit: false,
      },
      host: { available: false, ramUsedPercent: null, ramAvailableMb: null, cpuPercent: null },
    };
  }
}
