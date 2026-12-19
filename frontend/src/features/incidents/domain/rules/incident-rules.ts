import { ACTION_LABELS, isOneOf, SECURITY_ACTION_TYPES } from '@/core/domain';
import type { AgentDecision, IncidentDetail, TimelineEntry, TimelineTone } from '../entities/incident';

const AGENT_LABELS: Record<string, string> = {
  fraud_agent: 'Fraud Detection Agent',
  cyber_agent: 'Cyber Security Agent',
  response_agent: 'Response Agent',
  orchestrator: 'Orchestrateur',
};

export function agentLabel(agent: string): string {
  if (agent.startsWith('admin')) return 'Administrateur';
  return AGENT_LABELS[agent] ?? agent;
}

export function actionLabel(type: string): string {
  return isOneOf(SECURITY_ACTION_TYPES, type) ? ACTION_LABELS[type] : type;
}

const INCIDENT_TYPE_LABELS: Record<string, string> = {
  BRUTE_FORCE: 'Force brute',
  SQL_INJECTION: 'Injection SQL',
  SESSION_HIJACK: 'Vol de session',
  ACCOUNT_TAKEOVER_SUSPECTED: 'Prise de contrôle du compte',
  SIM_SWAP: 'Échange de carte SIM',
  PRIVILEGE_ESCALATION: 'Accès non autorisé',
  FRAUD_SUSPECTED: 'Fraude suspectée',
  FRAUD_CONFIRMED: 'Fraude confirmée',
};

export function incidentTypeLabel(type: string): string {
  return INCIDENT_TYPE_LABELS[type] ?? type.replace(/_/g, ' ');
}

export const DECISION_LABELS: Record<AgentDecision, string> = {
  ALLOW: 'Autoriser',
  SUSPEND: 'Suspendre',
  REJECT: 'Rejeter',
  VERIFY: 'Vérifier',
  CONTAIN: 'Confiner',
  MONITOR: 'Surveiller',
  ADAPT: 'Stratégie alternative',
  ESCALATE: 'Escalader',
};

export function decisionTone(d: AgentDecision): TimelineTone {
  switch (d) {
    case 'ALLOW':
      return 'success';
    case 'MONITOR':
      return 'neutral';
    case 'SUSPEND':
    case 'VERIFY':
    case 'ADAPT':
      return 'warning';
    case 'CONTAIN':
      return 'gold';
    case 'REJECT':
    case 'ESCALATE':
      return 'danger';
  }
}

/** Chronologie : événement → analyse → action → vérification, triée dans le temps. */
export function buildTimeline(detail: IncidentDetail): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  for (const e of detail.events) {
    entries.push({
      id: e.id,
      at: e.createdAt,
      kind: 'EVENT',
      title: `Événement ${e.type}`,
      description: `${e.details}${e.ipAddress ? ` — ${e.ipAddress}${e.country ? ` (${e.country})` : ''}` : ''}`,
      tone: e.severity === 'LOW' ? 'neutral' : 'warning',
      actor: 'Backend bancaire',
    });
  }
  for (const d of detail.decisions) {
    entries.push({
      id: d.id,
      at: d.createdAt,
      kind: 'ANALYSIS',
      title: `${agentLabel(d.agent)} : ${DECISION_LABELS[d.decision]}${d.threatType ? ` · ${d.threatType}` : ''}`,
      description: d.reason,
      tone: decisionTone(d.decision),
      actor: d.agent,
    });
  }
  for (const a of detail.actions) {
    entries.push({
      id: a.id,
      at: a.createdAt,
      kind: 'ACTION',
      title: `${actionLabel(a.actionType)} → ${a.targetType} ${a.targetId}`,
      description:
        a.status === 'SUCCESS'
          ? `${a.message ?? 'Mesure appliquée'}${a.verified ? ' · vérifiée' : ''}`
          : `Échec : ${a.message ?? a.errorCode ?? 'mesure non aboutie'}`,
      tone: a.status === 'SUCCESS' ? 'success' : a.status === 'FAILED' ? 'danger' : 'warning',
      actor: a.agent,
    });
  }
  for (const v of detail.verifications) {
    entries.push({
      id: `${v.id}-req`,
      at: v.createdAt,
      kind: 'VERIFICATION',
      title: 'Vérification demandée au client',
      description: 'Confirmation ou contestation via un canal authentifié',
      tone: 'gold',
      actor: 'Client',
    });
    if (v.respondedAt) {
      entries.push({
        id: `${v.id}-resp`,
        at: v.respondedAt,
        kind: 'CLIENT',
        title: `Réponse du client : ${v.status === 'CONFIRMED' ? 'confirmée' : v.status === 'DENIED' ? 'contestée' : 'expirée'}`,
        description:
          v.status === 'DENIED'
            ? 'Fraude confirmée par le client'
            : v.status === 'CONFIRMED'
              ? 'Identité vérifiée, opération confirmée'
              : 'Aucune réponse avant expiration',
        tone: v.status === 'DENIED' ? 'danger' : v.status === 'CONFIRMED' ? 'success' : 'neutral',
        actor: 'Client',
      });
    }
  }
  return entries.sort((a, b) => a.at.getTime() - b.at.getTime() || kindOrder(a) - kindOrder(b));
}

const ORDER: Record<TimelineEntry['kind'], number> = {
  EVENT: 0,
  ANALYSIS: 1,
  ACTION: 2,
  VERIFICATION: 3,
  CLIENT: 4,
};
const kindOrder = (e: TimelineEntry) => ORDER[e.kind];

export function isActive(status: string): boolean {
  return status === 'OPEN' || status === 'INVESTIGATING' || status === 'ESCALATED';
}
