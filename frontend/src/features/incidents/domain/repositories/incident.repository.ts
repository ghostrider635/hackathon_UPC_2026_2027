import type { IncidentStatus } from '@/core/domain';
import type { AgentAction, AIDecisionEvent, Incident, IncidentDetail } from '../entities/incident';

export interface IncidentRepository {
  list(status?: IncidentStatus): Promise<Incident[]>;
  get(id: string): Promise<IncidentDetail>;
  resolve(id: string): Promise<Incident>;
  actions(limit: number): Promise<AgentAction[]>;
  feed(limit: number): Promise<AIDecisionEvent[]>;
}
