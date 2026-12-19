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
import type { Currency } from '@/core/domain';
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

/** Hash FNV-1a : dérive des valeurs stables (PAN masqué, validité) à partir du numéro de compte. */
function stableHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Habillage visuel de la carte selon la devise du compte affilié. */
const CARD_THEMES: Record<Currency, { surface: string; symbol: string; tag: string }> = {
  USD: {
    surface: 'linear-gradient(135deg, #f4f5f6 0%, #c9ccd1 28%, #eef0f2 52%, #b4b8be 78%, #dfe1e4 100%)',
    symbol: '$',
    tag: 'Dollar US',
  },
  CDF: {
    surface: 'linear-gradient(135deg, #fff3a3 0%, #ffd400 30%, #fbe680 55%, #e6bf00 80%, #ffe76a 100%)',
    symbol: 'FC',
    tag: 'Franc congolais',
  },
};

/** Visuel « carte bancaire » (format ISO ID-1) rattaché au compte. */
export function BankCardVisual({ account, holderName }: { account: Account; holderName?: string }) {
  const theme = CARD_THEMES[account.balance.currency];
  const h = stableHash(account.number);
  const last4 = String(h % 10000).padStart(4, '0');
  const month = String((h % 12) + 1).padStart(2, '0');
  const year = String(27 + ((h >>> 8) % 4));
  return (
    <div
      className="relative aspect-[1.586] w-full overflow-hidden rounded-xl text-neutral-800 [container-type:inline-size] shadow-[0_12px_30px_-10px_rgba(0,0,0,0.7)] ring-1 ring-black/10"
      style={{ background: theme.surface }}
      role="img"
      aria-label={`Carte Visa ${theme.tag}, se terminant par ${last4}, liée au compte ${account.number}`}
    >
      {/* Lignes ondulées en filigrane */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-40"
        viewBox="0 0 320 200"
        preserveAspectRatio="none"
        aria-hidden
      >
        {Array.from({ length: 14 }, (_, i) => (
          <path
            key={i}
            d={`M-10 ${40 + i * 6} C 80 ${-10 + i * 9}, 170 ${130 + i * 3}, 330 ${20 + i * 8}`}
            fill="none"
            stroke="white"
            strokeWidth="1.2"
          />
        ))}
      </svg>
      <span
        className="pointer-events-none absolute right-6 top-[38%] select-none text-[length:9cqw] font-bold italic tracking-tight text-black/[0.06]"
        aria-hidden
      >
        is my bank.
      </span>

      <div className="relative flex h-full flex-col justify-between p-[6%]" aria-hidden>
        <div className="flex items-start justify-between">
          <span className="text-[length:6.9cqw] font-extrabold leading-none tracking-[0.12em] text-neutral-700">RAWBANK</span>
          <span className="grid h-[13cqw] w-[13cqw] place-items-center rounded-full border-2 border-white/90 text-[length:5.8cqw] font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]">
            {theme.symbol}
          </span>
        </div>

        <div>
          <p className="num text-[length:5.4cqw] font-medium tracking-[0.14em] text-neutral-800">
            4324 XXXX XXXX {last4}
          </p>
          <p className="num mt-[1cqw] truncate text-[length:3.5cqw] uppercase tracking-wide text-neutral-600">
            Compte affilié · <span className="font-semibold text-neutral-800">{account.number}</span>
          </p>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[length:3.5cqw] font-medium text-neutral-600">Validité</p>
            <p className="num text-[length:5.2cqw] font-semibold leading-tight">
              {month}/{year}
            </p>
            {holderName && (
              <p className="mt-[0.5cqw] truncate text-[length:4cqw] font-semibold uppercase tracking-wider">{holderName}</p>
            )}
          </div>
          <span className="text-[length:7.7cqw] font-black italic leading-none tracking-tight text-[#1a1f71]">VISA</span>
        </div>
      </div>
    </div>
  );
}

export function AccountCard({
  account,
  highlight = false,
  holderName,
}: {
  account: Account;
  highlight?: boolean;
  holderName?: string;
}) {
  const hidden = useBalanceVisibility((s) => s.hidden);
  return (
    <Card
      className={cn(
        'relative flex w-full flex-col gap-4 overflow-hidden p-4 sm:flex-row sm:items-center',
        highlight && 'border-gold/40',
      )}
<<<<<<< HEAD
    >
      <div className="w-full shrink-0 sm:w-[46%]">
        <BankCardVisual account={account} holderName={holderName} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
            <Landmark className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
            <span className="truncate">{account.label}</span>
          </div>
          <BalanceToggle />
        </div>
        <p className="mt-3 text-[10px] uppercase tracking-wider text-muted">Solde disponible</p>
        <p
          className={cn(
            'num text-[1.6rem] font-semibold leading-tight tracking-tight',
            highlight ? 'text-gold' : 'text-white',
          )}
          aria-live="polite"
        >
          {hidden ? '••••••' : formatMoney(account.balance)}
        </p>
        <p className="num mt-1 truncate text-[11px] text-muted">
          {maskAccountNumber(account.number)} · mis à jour {formatRelative(account.updatedAt)}
        </p>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-ink-700 pt-3">
          <StatusBadge status={account.status} />
          <RiskBadge level={account.riskLevel} />
        </div>
=======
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
>>>>>>> 5380e931cd6ca2fad92f89cca057c49ce166d24cb676f8ebb09c765e502b1c81
      </div>
    </Card>
  );
}

export function AccountCardSkeleton() {
  return (
    <Card className="flex w-full flex-col gap-4 p-4 sm:flex-row sm:items-center">
      <Skeleton className="aspect-[1.586] w-full shrink-0 rounded-xl sm:w-[46%]" />
      <div className="flex-1 space-y-3">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-3 w-36" />
      </div>
    </Card>
  );
}
