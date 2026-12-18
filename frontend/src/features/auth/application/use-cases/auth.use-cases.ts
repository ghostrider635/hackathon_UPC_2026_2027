import { AppError } from '@/core/domain';
import type { AuthSession, Credentials, Registration, User } from '../../domain/entities/user';
import type { AuthRepository } from '../../domain/repositories/auth.repository';
import { isAcceptablePassword } from '../../domain/rules/password-strength';

export async function loginUseCase(repo: AuthRepository, credentials: Credentials): Promise<AuthSession> {
  const username = credentials.username.trim();
  if (!username || !credentials.password)
    throw new AppError('VALIDATION', 'Identifiant et mot de passe requis.');
  const session = await repo.login({ username, password: credentials.password });
  if (session.user.status !== 'ACTIVE') {
    await repo.logout();
    throw new AppError('FORBIDDEN', 'Ce compte utilisateur est désactivé.');
  }
  return session;
}

export async function registerUseCase(repo: AuthRepository, data: Registration): Promise<User> {
  if (!isAcceptablePassword(data.password)) {
    throw new AppError('VALIDATION', 'Le mot de passe ne respecte pas la politique de sécurité.');
  }
  return repo.register({ ...data, email: data.email.trim().toLowerCase(), username: data.username.trim() });
}

export async function logoutUseCase(repo: AuthRepository): Promise<void> {
  try {
    await repo.logout();
  } catch {
    // La déconnexion locale doit toujours aboutir, même si le serveur est injoignable.
  }
}

/** Restaure la session au chargement si un jeton est présent. */
export async function restoreSessionUseCase(repo: AuthRepository): Promise<User | null> {
  if (!repo.hasStoredSession()) return null;
  try {
    return await repo.me();
  } catch {
    return null;
  }
}
