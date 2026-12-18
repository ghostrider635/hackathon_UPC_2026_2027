import type { ReactNode } from 'react';
import { RISK_LABELS, STATUS_LABELS, type AnyStatus, type RiskLevel } from '@/core/domain';
import { cn } from '../cn';

export type Tone = 'success' | 'warning' | 'danger' | 'critical' | 'neutral' | 'gold';

const tones: Record<Tone, string> = {
  success: 'bg-success/10 text-success border-success/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  danger: 'bg-danger/10 text-danger border-danger/30',
  critical: 'bg-critical/25 text-white border-critical/70',
  neutral: 'bg-ink-800 text-neutral-300 border-ink-700',
  gold: 'bg-gold/10 text-gold border-gold/40',
};

export function Badge({
  tone = 'neutral',
  children,
  dot = true,
}: {
  tone?: Tone;
  children: ReactNode;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
        tones[tone],
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export const STATUS_TONES: Record<AnyStatus, Tone> = {
  PENDING_ANALYSIS: 'warning',
  APPROVED: 'success',
  EXECUTED: 'success',
  SUSPENDED: 'warning',
  REJECTED: 'danger',
  PENDING_VERIFICATION: 'warning',
  ACTIVE: 'success',
  REVOKED: 'danger',
  EXPIRED: 'neutral',
  RESTRICTED: 'warning',
  BLOCKED: 'critical',
  OPEN: 'danger',
  INVESTIGATING: 'warning',
  CONTAINED: 'gold',
  RESOLVED: 'success',
  ESCALATED: 'critical',
  PENDING: 'warning',
  SUCCESS: 'success',
  FAILED: 'danger',
  CONFIRMED: 'success',
  DENIED: 'danger',
  ALLOW: 'success',
  SUSPEND: 'warning',
  REJECT: 'danger',
  VERIFY: 'warning',
};

export function StatusBadge({ status }: { status: AnyStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}

export const RISK_TONES: Record<RiskLevel, Tone> = {
  LOW: 'success',
  MEDIUM: 'warning',
  HIGH: 'danger',
  CRITICAL: 'critical',
};

export function RiskBadge({ level, prefix = true }: { level: RiskLevel; prefix?: boolean }) {
  return (
    <Badge tone={RISK_TONES[level]}>
      {prefix ? 'Risque ' : ''}
      {RISK_LABELS[level].toLowerCase()}
    </Badge>
  );
}
