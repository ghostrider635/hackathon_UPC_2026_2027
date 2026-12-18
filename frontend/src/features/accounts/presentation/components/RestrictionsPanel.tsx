import { Info, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { cn } from '@/core/presentation';
import type { Account } from '../../domain/entities/account';
import { restrictionsOf } from '../../domain/rules/account-rules';

const icons = { info: Info, warning: ShieldAlert, critical: ShieldX };
const tones = {
  info: 'border-gold/30 bg-gold/5 text-gold-soft',
  warning: 'border-warning/40 bg-warning/10 text-neutral-200',
  critical: 'border-critical/50 bg-critical/15 text-neutral-200',
};

/** Restrictions de sécurité actives sur l'ensemble des comptes. */
export function RestrictionsPanel({ accounts }: { accounts: readonly Account[] }) {
  const restrictions = accounts.flatMap((a) =>
    restrictionsOf(a).map((r) => ({ ...r, key: `${a.id}-${r.title}` })),
  );
  if (restrictions.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-success/30 bg-success/5 p-3.5 text-sm text-neutral-200">
        <ShieldCheck className="h-5 w-5 shrink-0 text-success" aria-hidden />
        Aucune restriction de sécurité : vos comptes fonctionnent normalement.
      </div>
    );
  }
  return (
    <ul className="space-y-2.5">
      {restrictions.map((r) => {
        const Icon = icons[r.level];
        return (
          <li
            key={r.key}
            className={cn('flex gap-3 rounded-xl border p-3.5', tones[r.level])}
            role={r.level === 'info' ? undefined : 'alert'}
          >
            <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div>
              <p className="text-sm font-medium text-white">{r.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed">{r.description}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
