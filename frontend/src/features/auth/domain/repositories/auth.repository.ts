import type { AuthSession, Credentials, Registration, User } from '../entities/user';

export interface AuthRepository {
  /** Authentifie et conserve le jeton (géré exclusivement par l'infrastructure). */
  login(credentials: Credentials): Promise<AuthSession>;
  register(data: Registration): Promise<User>;
  /** Révoque la session côté serveur puis oublie le jeton local. */
  logout(): Promise<void>;
  me(): Promise<User>;
  hasStoredSession(): boolean;
}
