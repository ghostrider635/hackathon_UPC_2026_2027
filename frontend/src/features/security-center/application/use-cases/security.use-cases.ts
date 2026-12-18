import { AppError } from '@/core/domain';
import type { ClientResponse, UserSession, VerificationRequest } from '../../domain/entities/security';
import type { SecurityRepository } from '../../domain/repositories/security.repository';
import { isActionable } from '../../domain/rules/security-rules';

export async function respondToVerification(
  repo: SecurityRepository,
  v: VerificationRequest,
  response: ClientResponse,
  password: string,
): Promise<VerificationRequest> {
  if (!isActionable(v))
    throw new AppError('CONFLICT', 'Cette demande de vérification a expiré ou a déjà été traitée.');
  if (!password)
    throw new AppError('VALIDATION', 'Saisissez votre mot de passe pour confirmer votre identité.');
  return repo.respond(v.id, response, password);
}

export async function revokeSession(repo: SecurityRepository, s: UserSession): Promise<void> {
  if (s.status !== 'ACTIVE') throw new AppError('CONFLICT', 'Cette session n’est plus active.');
  await repo.revokeSession(s.id);
}
