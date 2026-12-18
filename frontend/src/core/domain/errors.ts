/** Erreurs applicatives normalisées : la UI ne voit jamais une erreur Axios brute. */
export type AppErrorKind =
  | 'UNAUTHORIZED'
  | 'SESSION_REVOKED'
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION'
  | 'BUSINESS'
  | 'NETWORK'
  | 'TIMEOUT'
  | 'SERVER'
  | 'INVALID_RESPONSE';

export class AppError extends Error {
  readonly kind: AppErrorKind;
  readonly code: string | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    kind: AppErrorKind,
    message: string,
    options: { code?: string; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.kind = kind;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

export const DEFAULT_ERROR_MESSAGES: Record<AppErrorKind, string> = {
  UNAUTHORIZED: 'Veuillez vous reconnecter.',
  SESSION_REVOKED: 'Votre session a été révoquée par mesure de sécurité.',
  SESSION_EXPIRED: 'Votre session a expiré.',
  FORBIDDEN: "Vous n'avez pas les droits nécessaires pour cette opération.",
  RATE_LIMITED: 'Trop de tentatives depuis votre réseau. Réessayez plus tard.',
  NOT_FOUND: 'Ressource introuvable.',
  CONFLICT: 'Cette opération a déjà été enregistrée.',
  VALIDATION: 'Les données saisies sont invalides.',
  BUSINESS: "L'opération a été refusée.",
  NETWORK: 'Serveur injoignable. Vérifiez la connexion réseau.',
  TIMEOUT: "Le serveur n'a pas répondu à temps.",
  SERVER: 'Erreur interne du serveur.',
  INVALID_RESPONSE: 'Réponse du serveur inattendue.',
};

export function errorMessage(e: unknown): string {
  if (isAppError(e)) return e.message || DEFAULT_ERROR_MESSAGES[e.kind];
  if (e instanceof Error) return e.message;
  return 'Une erreur inattendue est survenue.';
}
