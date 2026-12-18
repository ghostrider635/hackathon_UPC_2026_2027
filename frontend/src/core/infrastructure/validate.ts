import type { z } from 'zod';
import { AppError } from '@/core/domain';
import { logger } from './logger';

/** Validation Zod à la frontière : toute réponse non conforme devient une AppError typée. */
export function parseDto<S extends z.ZodTypeAny>(schema: S, data: unknown, context: string): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    logger.error(`Réponse invalide : ${context}`, { issues: result.error.issues.slice(0, 5) });
    throw new AppError('INVALID_RESPONSE', `Réponse du serveur inattendue (${context}).`);
  }
  return result.data;
}
