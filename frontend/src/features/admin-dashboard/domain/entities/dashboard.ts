import type { Money, RiskLevel } from '@/core/domain';

export interface DashboardStats {
  readonly clients: number;
  readonly transactionsTotal: number;
  readonly authorized: number;
  readonly suspended: number;
  readonly rejected: number;
  readonly pendingAnalysis: number;
  readonly fraudConfirmed: number;
  readonly protectedFunds: Money;
  readonly attacksDetected: number;
  readonly sessionsRevoked: number;
  readonly accountsRestricted: number;
  readonly incidentsOpen: number;
  readonly incidentsTotal: number;
  readonly aiDecisions: number;
  readonly actionsSuccess: number;
  readonly actionsFailed: number;
  readonly verificationsConfirmed: number;
  readonly verificationsDenied: number;
  readonly verificationsPending: number;
}

export interface DailyStatusPoint {
  readonly date: Date;
  readonly executed: number;
  readonly suspended: number;
  readonly rejected: number;
  readonly pending: number;
}

export interface DashboardCharts {
  readonly transactionsByDay: readonly DailyStatusPoint[];
  readonly riskDistribution: readonly { readonly level: RiskLevel; readonly count: number }[];
  readonly attacksByType: readonly { readonly type: string; readonly count: number }[];
  readonly protectedFunds: readonly { readonly date: Date; readonly amount: Money }[];
}

export interface AIHealth {
  readonly available: boolean | null;
  readonly latencyMs: number | null;
  readonly checkedAt: Date | null;
  readonly lastError: string | null;
  readonly url: string | null;
}
