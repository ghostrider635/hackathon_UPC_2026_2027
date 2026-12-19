import { createToken } from '@/core/application/di';
import type { ResilienceRepository } from '../domain/repositories/resilience.repository';

export const ResilienceRepositoryToken = createToken<ResilienceRepository>('ResilienceRepository');
