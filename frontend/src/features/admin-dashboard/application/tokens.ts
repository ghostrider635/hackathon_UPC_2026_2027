import { createToken } from '@/core/application/di';
import type { DashboardRepository } from '../domain/repositories/dashboard.repository';

export const DashboardRepositoryToken = createToken<DashboardRepository>('DashboardRepository');
