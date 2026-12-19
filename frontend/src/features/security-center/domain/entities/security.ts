import type {
  Money,
  SessionStatus,
  TransactionStatus,
  TransactionType,
  VerificationStatus,
} from '@/core/domain';

export type NotificationType = 'INFO' | 'SECURITY' | 'TRANSACTION' | 'VERIFICATION' | 'ADMIN' | 'ESCALATION';
export type NotificationSeverity = 'info' | 'success' | 'warning' | 'critical';

export interface SecurityNotification {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  readonly type: NotificationType;
  readonly isRead: boolean;
  readonly createdAt: Date;
}

export interface UserSession {
  readonly id: string;
  readonly ipAddress: string;
  readonly deviceId: string;
  readonly deviceLabel: string;
  readonly country: string;
  readonly status: SessionStatus;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly current: boolean;
}

export interface Device {
  readonly deviceId: string;
  readonly label: string;
  readonly lastSeen: Date;
  readonly countries: readonly string[];
  readonly activeSessions: number;
  readonly totalSessions: number;
  readonly current: boolean;
}

export interface VerificationTransaction {
  readonly id: string;
  readonly amount: Money;
  readonly counterparty: string;
  readonly type: TransactionType;
  readonly status: TransactionStatus;
  readonly aiReason: string | null;
  readonly createdAt: Date;
}

export interface VerificationRequest {
  readonly id: string;
  readonly transactionId: string;
  readonly incidentId: string | null;
  readonly status: VerificationStatus;
  readonly expiresAt: Date;
  readonly respondedAt: Date | null;
  readonly createdAt: Date;
  readonly transaction: VerificationTransaction | null;
}

export type ClientResponse = 'CONFIRMED' | 'DENIED';

export interface SystemStatus {
  readonly aiAvailable: boolean | null;
  readonly aiLatencyMs: number | null;
  readonly checkedAt: Date | null;
}

/**
 * Échange de carte SIM (« SIM swap ») : un fraudeur obtient un duplicata de la SIM du client
 * chez l'opérateur pour recevoir ses SMS et codes de confirmation. Signal fourni par l'opérateur.
 */
export interface SimStatus {
  /** Numéro masqué (ex. « +243 81 *** **01 »), jamais le numéro complet. */
  readonly phoneMasked: string | null;
  readonly changedAt: Date | null;
  /** Fin de la période de protection renforcée décidée par la banque. */
  readonly protectedUntil: Date | null;
}
