import { moneyFromDecimal } from '@/core/domain';
import type {
  SecurityNotification,
  SimStatus,
  SystemStatus,
  UserSession,
  VerificationRequest,
} from '../../domain/entities/security';
import type {
  NotificationDto,
  SessionDto,
  SimStatusDto,
  SystemStatusDto,
  VerificationDto,
} from '../dto/security.dto';

export const toNotification = (d: NotificationDto): SecurityNotification => ({
  id: d.id,
  title: d.title,
  message: d.message,
  type: d.type,
  isRead: d.is_read,
  createdAt: new Date(d.created_at),
});

export const toSession = (d: SessionDto): UserSession => ({
  id: d.id,
  ipAddress: d.ip_address ?? '—',
  deviceId: d.device_id ?? 'inconnu',
  deviceLabel: d.device_label ?? 'Appareil inconnu',
  country: d.country ?? 'Inconnu',
  status: d.status,
  createdAt: new Date(d.created_at),
  expiresAt: new Date(d.expires_at),
  revokedAt: d.revoked_at ? new Date(d.revoked_at) : null,
  current: d.current,
});

export const toVerification = (d: VerificationDto): VerificationRequest => ({
  id: d.id,
  transactionId: d.transaction_id,
  incidentId: d.incident_id ?? null,
  status: d.status,
  expiresAt: new Date(d.expires_at),
  respondedAt: d.responded_at ? new Date(d.responded_at) : null,
  createdAt: new Date(d.created_at),
  transaction: d.transaction
    ? {
        id: d.transaction.id,
        amount: moneyFromDecimal(d.transaction.amount, d.transaction.currency),
        counterparty: d.transaction.counterparty ?? '—',
        type: d.transaction.transaction_type,
        status: d.transaction.status,
        aiReason: d.transaction.ai_reason ?? null,
        createdAt: new Date(d.transaction.created_at),
      }
    : null,
});

export const toSystemStatus = (d: SystemStatusDto): SystemStatus => ({
  aiAvailable: d.ai_engine.available,
  aiLatencyMs: d.ai_engine.latency_ms ?? null,
  checkedAt: d.ai_engine.last_checked ? new Date(d.ai_engine.last_checked) : null,
});

const dateOrNull = (v: string | null | undefined): Date | null => (v ? new Date(v) : null);

export const toSimStatus = (d: SimStatusDto): SimStatus => ({
  phoneMasked: d.phone_masked ?? null,
  changedAt: dateOrNull(d.sim_changed_at),
  protectedUntil: dateOrNull(d.protection_until),
});
