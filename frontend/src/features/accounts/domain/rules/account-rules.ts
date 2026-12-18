import { RISK_ORDER, type Currency, type RiskLevel } from '@/core/domain';
import type { Account } from '../entities/account';

export interface Restriction {
  readonly level: 'info' | 'warning' | 'critical';
  readonly title: string;
  readonly description: string;
}

export function canDebit(account: Pick<Account, 'status'>): boolean {
  return account.status === 'ACTIVE';
}

/** Restrictions de sécurité actives, formulées pour le client. */
export function restrictionsOf(account: Account): Restriction[] {
  const list: Restriction[] = [];
  if (account.status === 'RESTRICTED') {
    list.push({
      level: 'warning',
      title: 'Opérations sortantes suspendues',
      description: `Le compte ${account.label} est temporairement restreint suite à une alerte de sécurité. Les virements et paiements sont bloqués ; les dépôts restent possibles.`,
    });
  }
  if (account.status === 'BLOCKED') {
    list.push({
      level: 'critical',
      title: 'Compte bloqué',
      description: 'Toutes les opérations sont suspendues. Contactez votre conseiller RawSecure.',
    });
  }
  if (RISK_ORDER[account.riskLevel] >= RISK_ORDER.HIGH) {
    list.push({
      level: 'info',
      title: 'Surveillance renforcée',
      description:
        'Vos opérations font l’objet d’une analyse renforcée par nos agents de sécurité. Des vérifications supplémentaires peuvent vous être demandées.',
    });
  }
  return list;
}

export function worstRisk(accounts: readonly Account[]): RiskLevel {
  return accounts.reduce<RiskLevel>(
    (acc, a) => (RISK_ORDER[a.riskLevel] > RISK_ORDER[acc] ? a.riskLevel : acc),
    'LOW',
  );
}

export function totalsByCurrency(accounts: readonly Account[]): { currency: Currency; minor: number }[] {
  const map = new Map<Currency, number>();
  accounts.forEach((a) => map.set(a.balance.currency, (map.get(a.balance.currency) ?? 0) + a.balance.minor));
  return [...map].map(([currency, minor]) => ({ currency, minor }));
}
