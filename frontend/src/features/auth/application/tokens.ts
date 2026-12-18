import { createToken } from '@/core/application/di';
import type { AuthRepository } from '../domain/repositories/auth.repository';

export const AuthRepositoryToken = createToken<AuthRepository>('AuthRepository');
