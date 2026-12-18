import { createToken } from '@/core/application/di';
import type { IncidentRepository } from '../domain/repositories/incident.repository';

export const IncidentRepositoryToken = createToken<IncidentRepository>('IncidentRepository');
