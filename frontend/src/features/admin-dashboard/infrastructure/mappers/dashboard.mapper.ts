import { moneyFromDecimal } from '@/core/domain';
import type { AIHealth, DashboardCharts, DashboardStats } from '../../domain/entities/dashboard';
import type { AIHealthDto, ChartsDto, StatsDto } from '../dto/dashboard.dto';

export const toStats = (d: StatsDto): DashboardStats => ({
  clients: d.clients,
  transactionsTotal: d.transactions_total,
  authorized: d.transactions_authorized,
  suspended: d.transactions_suspended,
  rejected: d.transactions_rejected,
  pendingAnalysis: d.transactions_pending_analysis,
  fraudConfirmed: d.fraud_confirmed,
  protectedFunds: moneyFromDecimal(d.protected_funds_usd, 'USD'),
  attacksDetected: d.attacks_detected,
  sessionsRevoked: d.sessions_revoked,
  accountsRestricted: d.accounts_restricted,
  incidentsOpen: d.incidents_open,
  incidentsTotal: d.incidents_total,
  aiDecisions: d.ai_decisions,
  actionsSuccess: d.actions_success,
  actionsFailed: d.actions_failed,
  verificationsConfirmed: d.verifications_confirmed,
  verificationsDenied: d.verifications_denied,
  verificationsPending: d.verifications_pending,
});

export const toCharts = (d: ChartsDto): DashboardCharts => ({
  transactionsByDay: d.transactions_by_day.map((p) => ({ ...p, date: new Date(p.date) })),
  riskDistribution: d.risk_distribution.map((r) => ({ level: r.risk_level, count: r.count })),
  attacksByType: d.attacks_by_type,
  protectedFunds: d.protected_funds.map((p) => ({
    date: new Date(p.date),
    amount: moneyFromDecimal(p.amount_usd, 'USD'),
  })),
});

export const toAIHealth = (d: AIHealthDto): AIHealth => ({
  available: d.available,
  latencyMs: d.latency_ms ?? null,
  checkedAt: d.last_checked ? new Date(d.last_checked) : null,
  lastError: d.last_error ?? null,
  url: d.url ?? null,
});
