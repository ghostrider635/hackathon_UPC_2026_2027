import type { AIHealth, DashboardStats } from '../entities/dashboard';

export function protectionRate(
  s: Pick<DashboardStats, 'transactionsTotal' | 'suspended' | 'rejected'>,
): number {
  if (s.transactionsTotal === 0) return 0;
  return Math.round(((s.suspended + s.rejected) / s.transactionsTotal) * 1000) / 10;
}

export function actionSuccessRate(s: Pick<DashboardStats, 'actionsSuccess' | 'actionsFailed'>): number {
  const total = s.actionsSuccess + s.actionsFailed;
  return total === 0 ? 100 : Math.round((s.actionsSuccess / total) * 100);
}

export type HealthLevel = 'up' | 'degraded' | 'down' | 'unknown';

export function healthLevel(h: AIHealth): HealthLevel {
  if (h.available === null) return 'unknown';
  if (!h.available) return 'down';
  return h.latencyMs !== null && h.latencyMs > 1500 ? 'degraded' : 'up';
}

const ATTACK_LABELS: Record<string, string> = {
  BRUTE_FORCE: 'Force brute',
  SQL_INJECTION: 'Injection SQL',
  SESSION_HIJACK: 'Vol de session',
  ACCOUNT_TAKEOVER_SUSPECTED: 'Prise de contrôle',
  SIM_SWAP: 'Échange de carte SIM',
  PRIVILEGE_ESCALATION: 'Accès non autorisé',
  COMBINED_ATTACK: 'Attaque combinée',
  FRAUD_SUSPECTED: 'Fraude suspectée',
  FRAUD_CONFIRMED: 'Fraude confirmée',
  AGENT_REQUEST: 'Requête d’agent',
};

export function attackLabel(type: string): string {
  return ATTACK_LABELS[type] ?? type.replace(/_/g, ' ').toLowerCase();
}
