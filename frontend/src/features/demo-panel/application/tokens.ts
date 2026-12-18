import { createToken } from '@/core/application/di';
import type { DemoRepository } from '../domain/repositories/demo.repository';

export const DemoRepositoryToken = createToken<DemoRepository>('DemoRepository');
