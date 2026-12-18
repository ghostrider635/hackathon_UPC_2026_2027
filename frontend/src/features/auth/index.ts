// API publique de la feature auth
export type { User, AuthSession } from './domain/entities/user';
export { initials } from './domain/entities/user';
export type { AuthRepository } from './domain/repositories/auth.repository';
export { passwordStrength, isAcceptablePassword } from './domain/rules/password-strength';
export { AuthRepositoryToken } from './application/tokens';
export { useSessionStore, LOGOUT_MESSAGES, type LogoutReason } from './application/session.store';
export { useLogout, useCurrentUser } from './application/hooks/useAuth';
export { HttpAuthRepository } from './infrastructure/http-auth.repository';
export { MockAuthRepository } from './infrastructure/mock-auth.repository';
export { LoginPage, type DemoAccountHint } from './presentation/pages/LoginPage';
export { RegisterPage } from './presentation/pages/RegisterPage';
export { ProtectedRoute, SessionGate, GuestOnly } from './presentation/components/ProtectedRoute';
