import { createToken } from '@/core/application/di';
import type { SecurityRepository } from '../domain/repositories/security.repository';

export const SecurityRepositoryToken = createToken<SecurityRepository>('SecurityRepository');
