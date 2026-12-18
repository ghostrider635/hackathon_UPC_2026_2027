import type { IncidentStatus } from '@/core/domain';
import { http } from '@/core/infrastructure/http-client';
import { parseDto } from '@/core/infrastructure/validate';
import type { AgentAction, AIDecisionEvent, Incident, IncidentDetail } from '../domain/entities/incident';
import type { IncidentRepository } from '../domain/repositories/incident.repository';
import {
  ActionListDtoSchema,
  DecisionListDtoSchema,
  IncidentDetailDtoSchema,
  IncidentDtoSchema,
  IncidentListDtoSchema,
} from './dto/incident.dto';
import { toAction, toDecision, toIncident, toIncidentDetail } from './mappers/incident.mapper';

export class HttpIncidentRepository implements IncidentRepository {
  async list(status?: IncidentStatus): Promise<Incident[]> {
    const { data } = await http().get<unknown>('/api/admin/incidents', { params: status ? { status } : {} });
    return parseDto(IncidentListDtoSchema, data, 'GET /api/admin/incidents').map(toIncident);
  }
  async get(id: string): Promise<IncidentDetail> {
    const { data } = await http().get<unknown>(`/api/admin/incidents/${encodeURIComponent(id)}`);
    return toIncidentDetail(parseDto(IncidentDetailDtoSchema, data, 'GET /api/admin/incidents/{id}'));
  }
  async resolve(id: string): Promise<Incident> {
    const { data } = await http().post<unknown>(`/api/admin/incidents/${encodeURIComponent(id)}/resolve`);
    return toIncident(parseDto(IncidentDtoSchema, data, 'POST /api/admin/incidents/{id}/resolve'));
  }
  async actions(limit: number): Promise<AgentAction[]> {
    const { data } = await http().get<unknown>('/api/admin/actions', { params: { limit } });
    return parseDto(ActionListDtoSchema, data, 'GET /api/admin/actions').map(toAction);
  }
  async feed(limit: number): Promise<AIDecisionEvent[]> {
    const { data } = await http().get<unknown>('/api/admin/feed', { params: { limit } });
    return parseDto(DecisionListDtoSchema, data, 'GET /api/admin/feed').map(toDecision);
  }
}
