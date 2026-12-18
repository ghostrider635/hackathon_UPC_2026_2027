import { AppError } from '@/core/domain';
import type { Incident, IncidentDetail, TimelineEntry } from '../../domain/entities/incident';
import type { IncidentRepository } from '../../domain/repositories/incident.repository';
import { buildTimeline } from '../../domain/rules/incident-rules';

export async function getIncidentWithTimeline(
  repo: IncidentRepository,
  id: string,
): Promise<IncidentDetail & { timeline: TimelineEntry[] }> {
  const detail = await repo.get(id);
  return { ...detail, timeline: buildTimeline(detail) };
}

export async function resolveIncident(repo: IncidentRepository, incident: Incident): Promise<Incident> {
  if (incident.status === 'RESOLVED') throw new AppError('CONFLICT', 'Incident déjà résolu.');
  return repo.resolve(incident.id);
}
