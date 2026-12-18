/** Statuts normalisés partagés par la banque et le moteur IA (cahier des charges, section 6). */

export const TRANSACTION_STATUSES = [
  'PENDING_ANALYSIS',
  'APPROVED',
  'EXECUTED',
  'SUSPENDED',
  'REJECTED',
  'PENDING_VERIFICATION',
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const SESSION_STATUSES = ['ACTIVE', 'REVOKED', 'EXPIRED'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const ACCOUNT_STATUSES = ['ACTIVE', 'RESTRICTED', 'BLOCKED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const INCIDENT_STATUSES = ['OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED', 'ESCALATED'] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const ACTION_STATUSES = ['PENDING', 'SUCCESS', 'FAILED'] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

export const VERIFICATION_STATUSES = ['PENDING', 'CONFIRMED', 'DENIED', 'EXPIRED'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const AI_DECISIONS = ['ALLOW', 'SUSPEND', 'REJECT', 'VERIFY'] as const;
export type AIDecision = (typeof AI_DECISIONS)[number];

export const TRANSACTION_TYPES = ['TRANSFER', 'PAYMENT'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const USER_ROLES = ['CLIENT', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const SECURITY_ACTION_TYPES = [
  'REVOKE_SESSION',
  'REVOKE_ALL_SESSIONS',
  'SUSPEND_TRANSACTION',
  'REJECT_TRANSACTION',
  'RESTRICT_ACCOUNT',
  'RATE_LIMIT_SOURCE',
  'REQUEST_VERIFICATION',
  'NOTIFY_CLIENT',
  'NOTIFY_ADMIN',
  'MONITOR_ACCOUNT',
] as const;
export type SecurityActionType = (typeof SECURITY_ACTION_TYPES)[number];

/** Union de tous les statuts affichables par <StatusBadge />. */
export type AnyStatus =
  | TransactionStatus
  | SessionStatus
  | AccountStatus
  | IncidentStatus
  | ActionStatus
  | VerificationStatus
  | AIDecision;

export const RISK_ORDER: Record<RiskLevel, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

export function maxRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_ORDER[a] >= RISK_ORDER[b] ? a : b;
}

export function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

/** Libellés français. */
export const STATUS_LABELS: Record<AnyStatus, string> = {
  PENDING_ANALYSIS: 'Analyse en cours',
  APPROVED: 'Approuvée',
  EXECUTED: 'Exécutée',
  SUSPENDED: 'Suspendue',
  REJECTED: 'Rejetée',
  PENDING_VERIFICATION: 'Vérification requise',
  ACTIVE: 'Actif',
  REVOKED: 'Révoquée',
  EXPIRED: 'Expirée',
  RESTRICTED: 'Restreint',
  BLOCKED: 'Bloqué',
  OPEN: 'Ouvert',
  INVESTIGATING: 'En investigation',
  CONTAINED: 'Contenu',
  RESOLVED: 'Résolu',
  ESCALATED: 'Escaladé',
  PENDING: 'En attente',
  SUCCESS: 'Réussie',
  FAILED: 'Échouée',
  CONFIRMED: 'Confirmée',
  DENIED: 'Contestée',
  ALLOW: 'Autoriser',
  SUSPEND: 'Suspendre',
  REJECT: 'Rejeter',
  VERIFY: 'Vérifier',
};

export const RISK_LABELS: Record<RiskLevel, string> = {
  LOW: 'Faible',
  MEDIUM: 'Modéré',
  HIGH: 'Élevé',
  CRITICAL: 'Critique',
};

export const ACTION_LABELS: Record<SecurityActionType, string> = {
  REVOKE_SESSION: 'Révocation de session',
  REVOKE_ALL_SESSIONS: 'Révocation de toutes les sessions',
  SUSPEND_TRANSACTION: 'Suspension de transaction',
  REJECT_TRANSACTION: 'Rejet de transaction',
  RESTRICT_ACCOUNT: 'Restriction du compte',
  RATE_LIMIT_SOURCE: 'Limitation de la source',
  REQUEST_VERIFICATION: 'Demande de vérification',
  NOTIFY_CLIENT: 'Notification client',
  NOTIFY_ADMIN: 'Alerte administrateur',
  MONITOR_ACCOUNT: 'Surveillance renforcée',
};

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  TRANSFER: 'Virement',
  PAYMENT: 'Paiement',
};
