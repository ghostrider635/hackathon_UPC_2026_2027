import { moneyFromDecimal } from '@/core/domain';
import type {
  AgentAction,
  AIDecisionEvent,
  Incident,
  IncidentDetail,
  SecurityEventEntry,
} from '../../domain/entities/incident';
import type { ActionDto, DecisionDto, EventDto, IncidentDetailDto, IncidentDto } from '../dto/incident.dto';

const date = (s: string | null | undefined) => (s ? new Date(s) : null);

export const toIncident = (d: IncidentDto): Incident => ({
  id: d.id,
  type: d.incident_type,
  severity: d.severity,
  status: d.status,
  userName: d.user_name ?? null,
  aiReason: d.ai_reason ?? null,
  transactionId: d.transaction_id ?? null,
  sessionId: d.session_id ?? null,
  actionsCount: d.actions_count,
  createdAt: new Date(d.created_at),
  resolvedAt: date(d.resolved_at),
});

export const toAction = (d: ActionDto): AgentAction => ({
  id: d.id,
  incidentId: d.incident_id,
  agent: d.agent_name,
  actionType: d.action_type,
  targetType: d.target_type,
  targetId: d.target_id,
  reason: d.reason ?? null,
  status: d.status,
  verified: d.verified,
  message: d.message ?? null,
  errorCode: d.error_code ?? null,
  createdAt: new Date(d.created_at),
  verifiedAt: date(d.verified_at),
});

export const toDecision = (d: DecisionDto): AIDecisionEvent => ({
  id: d.id,
  createdAt: new Date(d.created_at),
  agent: d.agent,
  incidentId: d.incident_id ?? null,
  subjectType: d.subject_type,
  subjectId: d.subject_id,
  decision: d.decision,
  threatType: d.threat_type ?? null,
  riskLevel: d.risk_level,
  reason: d.reason,
  recommendedActions: d.recommended_actions,
  results: d.results.map((r) => ({
    actionId: r.action_id,
    actionType: r.action_type,
    status: r.status,
    verified: r.verified,
  })),
});

const toEvent = (d: EventDto): SecurityEventEntry => ({
  id: d.id,
  type: d.event_type,
  ipAddress: d.ip_address ?? null,
  country: d.country ?? null,
  // Les détails sont affichés comme texte brut (jamais interprétés en HTML).
  details: typeof d.details === 'string' ? d.details : d.details ? JSON.stringify(d.details) : '',
  severity: d.severity,
  createdAt: new Date(d.created_at),
});

export const toIncidentDetail = (d: IncidentDetailDto): IncidentDetail => ({
  incident: toIncident(d.incident),
  events: d.events.map(toEvent),
  decisions: d.decisions.map(toDecision),
  actions: d.actions.map(toAction),
  verifications: d.verifications.map((v) => ({
    id: v.id,
    status: v.status,
    createdAt: new Date(v.created_at),
    respondedAt: date(v.responded_at),
  })),
  transaction: d.transaction
    ? {
        id: d.transaction.id,
        amount: moneyFromDecimal(d.transaction.amount, d.transaction.currency),
        status: d.transaction.status,
        counterparty: d.transaction.counterparty ?? '—',
        holderName: d.transaction.holder_name ?? null,
      }
    : null,
});
