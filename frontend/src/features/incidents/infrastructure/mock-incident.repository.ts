import type { IncidentStatus } from '@/core/domain';
import { parseDto } from '@/core/infrastructure/validate';
import { mockApi } from '@/mocks';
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

export class MockIncidentRepository implements IncidentRepository {
  async list(status?: IncidentStatus): Promise<Incident[]> {
    const data: unknown = await mockApi.admin.incidents(status);
    return parseDto(IncidentListDtoSchema, data, 'mock incidents').map(toIncident);
  }
  async get(id: string): Promise<IncidentDetail> {
    const data: unknown = await mockApi.admin.incident(id);
    return toIncidentDetail(parseDto(IncidentDetailDtoSchema, data, 'mock incident'));
  }
  async resolve(id: string): Promise<Incident> {
    const data: unknown = await mockApi.admin.resolveIncident(id);
    return toIncident(parseDto(IncidentDtoSchema, data, 'mock resolve'));
  }
  async actions(limit: number): Promise<AgentAction[]> {
    const data: unknown = await mockApi.admin.actions(limit);
    return parseDto(ActionListDtoSchema, data, 'mock actions').map(toAction);
  }
  async feed(limit: number): Promise<AIDecisionEvent[]> {
    const data: unknown = await mockApi.admin.feed(limit);
    return parseDto(DecisionListDtoSchema, data, 'mock feed').map(toDecision);
  }
}
