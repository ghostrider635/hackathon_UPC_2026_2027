import type {
  ClientResponse,
  SecurityNotification,
  SimStatus,
  SystemStatus,
  UserSession,
  VerificationRequest,
} from '../entities/security';

export interface SecurityRepository {
  notifications(): Promise<SecurityNotification[]>;
  markRead(id: string): Promise<void>;
  markAllRead(): Promise<void>;
  sessions(): Promise<UserSession[]>;
  revokeSession(id: string): Promise<void>;
  verifications(): Promise<VerificationRequest[]>;
  /** Réponse du client, authentifiée par une vérification renforcée (mot de passe). */
  respond(id: string, response: ClientResponse, password: string): Promise<VerificationRequest>;
  systemStatus(): Promise<SystemStatus>;
  /** État de la carte SIM signalé par l'opérateur ; null si le backend ne fournit pas encore ce signal. */
  simStatus(): Promise<SimStatus | null>;
}
