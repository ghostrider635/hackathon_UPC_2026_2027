import type {
  ActionStatus,
  IncidentStatus,
  Money,
  RiskLevel,
  TransactionStatus,
  VerificationStatus,
} from '@/core/domain';

export const AGENT_DECISIONS = [
  'ALLOW',
  'SUSPEND',
  'REJECT',
  'VERIFY',
  'CONTAIN',
  'MONITOR',
  'ADAPT',
  'ESCALATE',
] as const;
export type AgentDecision = (typeof AGENT_DECISIONS)[number];
export type DecisionSubject = 'TRANSACTION' | 'SECURITY_EVENT' | 'ACTION_RESULT' | 'CLIENT_RESPONSE';

export interface Incident {
  readonly id: string;
  readonly type: string;
  readonly severity: RiskLevel;
  readonly status: IncidentStatus;
  readonly userName: string | null;
  readonly aiReason: string | null;
  readonly transactionId: string | null;
  readonly sessionId: string | null;
  readonly actionsCount: number;
  readonly createdAt: Date;
  readonly resolvedAt: Date | null;
}

export interface AgentAction {
  readonly id: string;
  readonly incidentId: string;
  readonly agent: string;
  readonly actionType: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly reason: string | null;
  readonly status: ActionStatus;
  readonly verified: boolean;
  readonly message: string | null;
  readonly errorCode: string | null;
  readonly createdAt: Date;
  readonly verifiedAt: Date | null;
}

export interface AIDecisionEvent {
  readonly id: string;
  readonly createdAt: Date;
  readonly agent: string;
  readonly incidentId: string | null;
  readonly subjectType: DecisionSubject;
  readonly subjectId: string;
  readonly decision: AgentDecision;
  readonly threatType: string | null;
  readonly riskLevel: RiskLevel;
  readonly reason: string;
  readonly recommendedActions: readonly string[];
  readonly results: readonly {
    readonly actionId: string;
    readonly actionType: string;
    readonly status: ActionStatus;
    readonly verified: boolean;
  }[];
}

export interface SecurityEventEntry {
  readonly id: string;
  readonly type: string;
  readonly ipAddress: string | null;
  readonly country: string | null;
  readonly details: string;
  readonly severity: RiskLevel;
  readonly createdAt: Date;
}

export interface IncidentDetail {
  readonly incident: Incident;
  readonly events: readonly SecurityEventEntry[];
  readonly decisions: readonly AIDecisionEvent[];
  readonly actions: readonly AgentAction[];
  readonly verifications: readonly {
    readonly id: string;
    readonly status: VerificationStatus;
    readonly createdAt: Date;
    readonly respondedAt: Date | null;
  }[];
  readonly transaction: {
    readonly id: string;
    readonly amount: Money;
    readonly status: TransactionStatus;
    readonly counterparty: string;
    readonly holderName: string | null;
  } | null;
}

export type TimelineKind = 'EVENT' | 'ANALYSIS' | 'ACTION' | 'VERIFICATION' | 'CLIENT';
export type TimelineTone = 'neutral' | 'gold' | 'success' | 'warning' | 'danger';

export interface TimelineEntry {
  readonly id: string;
  readonly at: Date;
  readonly kind: TimelineKind;
  readonly title: string;
  readonly description: string;
  readonly tone: TimelineTone;
  readonly actor: string | null;
}
