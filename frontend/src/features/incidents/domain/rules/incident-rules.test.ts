import { describe, expect, it } from 'vitest';
import type { IncidentDetail } from '../entities/incident';
import { buildTimeline } from './incident-rules';

const t = (s: number) => new Date(Date.UTC(2026, 11, 18, 14, 0, s));

describe('buildTimeline', () => {
  it('ordonne événement → analyse → action → vérification', () => {
    const detail: IncidentDetail = {
      incident: {
        id: 'INC',
        type: 'SESSION_HIJACK',
        severity: 'HIGH',
        status: 'CONTAINED',
        userName: null,
        aiReason: null,
        transactionId: null,
        sessionId: null,
        actionsCount: 2,
        createdAt: t(0),
        resolvedAt: null,
      },
      events: [
        {
          id: 'E',
          type: 'SESSION_ANOMALY',
          ipAddress: '103.21.244.9',
          country: 'Singapour',
          details: 'IP différente',
          severity: 'MEDIUM',
          createdAt: t(0),
        },
      ],
      decisions: [
        {
          id: 'D',
          createdAt: t(0),
          agent: 'cyber_agent',
          incidentId: 'INC',
          subjectType: 'SECURITY_EVENT',
          subjectId: 'E',
          decision: 'CONTAIN',
          threatType: 'SESSION_HIJACK',
          riskLevel: 'HIGH',
          reason: 'r',
          recommendedActions: ['REVOKE_SESSION'],
          results: [],
        },
      ],
      actions: [
        {
          id: 'A2',
          incidentId: 'INC',
          agent: 'response_agent',
          actionType: 'REVOKE_ALL_SESSIONS',
          targetType: 'USER',
          targetId: 'U',
          reason: null,
          status: 'SUCCESS',
          verified: true,
          message: 'ok',
          errorCode: null,
          createdAt: t(2),
          verifiedAt: t(2),
        },
        {
          id: 'A1',
          incidentId: 'INC',
          agent: 'response_agent',
          actionType: 'REVOKE_SESSION',
          targetType: 'SESSION',
          targetId: 'S',
          reason: null,
          status: 'FAILED',
          verified: false,
          message: 'échec',
          errorCode: 'SIMULATED_FAILURE',
          createdAt: t(1),
          verifiedAt: t(1),
        },
      ],
      verifications: [{ id: 'V', status: 'DENIED', createdAt: t(3), respondedAt: t(4) }],
      transaction: null,
    };
    const timeline = buildTimeline(detail);
    expect(timeline.map((e) => e.id)).toEqual(['E', 'D', 'A1', 'A2', 'V-req', 'V-resp']);
    expect(timeline.find((e) => e.id === 'A1')?.tone).toBe('danger');
    expect(timeline.find((e) => e.id === 'A2')?.tone).toBe('success');
    expect(timeline.at(-1)?.title).toMatch(/contestée/);
  });
});
