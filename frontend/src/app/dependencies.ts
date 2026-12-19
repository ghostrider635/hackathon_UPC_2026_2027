import { Container } from '@/core/application/di';
import { env } from '@/core/infrastructure/env';
import { AccountRepositoryToken, HttpAccountRepository, MockAccountRepository } from '@/features/accounts';
import {
  DashboardRepositoryToken,
  HttpDashboardRepository,
  MockDashboardRepository,
} from '@/features/admin-dashboard';
import { AuthRepositoryToken, HttpAuthRepository, MockAuthRepository } from '@/features/auth';
import {
  BeneficiaryRepositoryToken,
  HttpBeneficiaryRepository,
  MockBeneficiaryRepository,
} from '@/features/beneficiaries';
import { DemoRepositoryToken, HttpDemoRepository, MockDemoRepository } from '@/features/demo-panel';
import {
  HttpIncidentRepository,
  IncidentRepositoryToken,
  MockIncidentRepository,
} from '@/features/incidents';
import {
  HttpResilienceRepository,
  MockResilienceRepository,
  ResilienceRepositoryToken,
} from '@/features/resilience';
import {
  HttpSecurityRepository,
  MockSecurityRepository,
  SecurityRepositoryToken,
} from '@/features/security-center';
import {
  AdminTransactionRepositoryToken,
  HttpAdminTransactionRepository,
  HttpTransactionRepository,
  MockAdminTransactionRepository,
  MockTransactionRepository,
  TransactionRepositoryToken,
} from '@/features/transactions';

/**
 * Composition root : SEUL endroit où l'on choisit entre implémentations simulées et HTTP.
 * Passer au vrai backend = VITE_USE_MOCKS=false + VITE_API_BASE_URL.
 */
export function createContainer(useMocks: boolean = env.useMocks): Container {
  const c = new Container();
  if (useMocks) {
    return c
      .register(AuthRepositoryToken, new MockAuthRepository())
      .register(AccountRepositoryToken, new MockAccountRepository())
      .register(TransactionRepositoryToken, new MockTransactionRepository())
      .register(AdminTransactionRepositoryToken, new MockAdminTransactionRepository())
      .register(BeneficiaryRepositoryToken, new MockBeneficiaryRepository())
      .register(SecurityRepositoryToken, new MockSecurityRepository())
      .register(DashboardRepositoryToken, new MockDashboardRepository())
      .register(IncidentRepositoryToken, new MockIncidentRepository())
      .register(ResilienceRepositoryToken, new MockResilienceRepository())
      .register(DemoRepositoryToken, new MockDemoRepository());
  }
  return c
    .register(AuthRepositoryToken, new HttpAuthRepository())
    .register(AccountRepositoryToken, new HttpAccountRepository())
    .register(TransactionRepositoryToken, new HttpTransactionRepository())
    .register(AdminTransactionRepositoryToken, new HttpAdminTransactionRepository())
    .register(BeneficiaryRepositoryToken, new HttpBeneficiaryRepository())
    .register(SecurityRepositoryToken, new HttpSecurityRepository())
    .register(DashboardRepositoryToken, new HttpDashboardRepository())
    .register(IncidentRepositoryToken, new HttpIncidentRepository())
    .register(ResilienceRepositoryToken, new HttpResilienceRepository())
    .register(DemoRepositoryToken, new HttpDemoRepository());
}
