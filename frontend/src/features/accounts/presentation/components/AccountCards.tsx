import { Eye, EyeOff, Landmark } from 'lucide-react';
import {
  Card,
  RiskBadge,
  Skeleton,
  StatusBadge,
  cn,
  formatMoney,
  formatRelative,
  maskAccountNumber,
} from '@/core/presentation';
import type { Account } from '../../domain/entities/account';
import { useBalanceVisibility } from '../../application/hooks/useAccounts';

export function BalanceToggle() {
  const { hidden, toggle } = useBalanceVisibility();
  return (
    <button
      onClick={toggle}
      className="rounded-lg p-1.5 text-muted transition-colors hover:text-accent"
      aria-label={hidden ? 'Afficher les soldes' : 'Masquer les soldes'}
      aria-pressed={hidden}
    >
      {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );
}

export function AccountCard({ account, highlight = false }: { account: Account; highlight?: boolean }) {
  const hidden = useBalanceVisibility((s) => s.hidden);
  return (
    <Card className={cn('relative overflow-hidden p-5', highlight && 'border-gold/40')}>
      {highlight && (
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-gold/10 blur-2xl"
          aria-hidden
        />
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted">
          <Landmark className="h-4 w-4 text-accent" aria-hidden />
          <span>{account.label}</span>
        </div>
        <BalanceToggle />
      </div>
      <p
        className={cn(
          'num mt-3 text-3xl font-semibold tracking-tight',
          highlight ? 'text-accent' : 'text-fg',
        )}
        aria-live="polite"
      >
        {hidden ? '••••••' : formatMoney(account.balance)}
      </p>
      <p className="num mt-1 text-xs text-muted">
        {maskAccountNumber(account.number)} · mis à jour {formatRelative(account.updatedAt)}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <StatusBadge status={account.status} />
        <RiskBadge level={account.riskLevel} />
      </div>
    </Card>
  );
}

export function AccountCardSkeleton() {
  return (
    <Card className="space-y-3 p-5">
      <Skeleton className="h-3 w-32" />
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-3 w-40" />
    </Card>
  );
}
