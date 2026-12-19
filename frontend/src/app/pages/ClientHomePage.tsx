import { CreditCard, Send, ShieldCheck, Users } from 'lucide-react';
import {
  AsyncContent,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  RiskBadge,
} from '@/core/presentation';
import {
  AccountCard,
  AccountCardSkeleton,
  RestrictionsPanel,
  useMyAccounts,
  worstRisk,
} from '@/features/accounts';
import { useCurrentUser } from '@/features/auth';
import { NotificationList, PendingVerificationsBanner, useNotifications } from '@/features/security-center';
import { RecentTransactions } from '@/features/transactions';

const QUICK = [
  { to: '/app/transfer', label: 'Virement', icon: Send },
  { to: '/app/payment', label: 'Paiement', icon: CreditCard },
  { to: '/app/beneficiaries', label: 'Bénéficiaires', icon: Users },
  { to: '/app/security', label: 'Sécurité', icon: ShieldCheck },
];

/** Tableau de bord client : composition de plusieurs features via leurs API publiques. */
export function ClientHomePage() {
  const user = useCurrentUser();
  const accounts = useMyAccounts();
  const notifications = useNotifications();
  return (
    <>
      <PageHeader
        title={`Bonjour ${user?.fullName.split(' ')[0] ?? ''}`}
        subtitle="Vos comptes sont surveillés en continu par nos agents de sécurité."
        actions={accounts.data && <RiskBadge level={worstRisk(accounts.data)} />}
      />
      <div className="space-y-4">
        <PendingVerificationsBanner />
        <AsyncContent
          query={accounts}
          loading={
            <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-2 xl:gap-6">
              <AccountCardSkeleton />
              <AccountCardSkeleton />
            </div>
          }
        >
          {(list) => (
            <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-2 xl:gap-6">
              {list.map((a, i) => (
                <AccountCard key={a.id} account={a} highlight={i === 0} holderName={user?.fullName} />
              ))}
            </div>
          )}
        </AsyncContent>
        <nav aria-label="Actions rapides" className="grid grid-cols-4 gap-2 sm:gap-3">
          {QUICK.map(({ to, label, icon: Icon }) => (
            <ButtonLink
              key={to}
              to={to}
              variant="secondary"
              className="h-auto flex-col gap-1.5 py-3 text-xs sm:text-sm"
              icon={<Icon className="h-5 w-5 text-accent" aria-hidden />}
            >
              {label}
            </ButtonLink>
          ))}
        </nav>
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <RecentTransactions />
          <div className="space-y-4">
            <Card>
              <CardHeader title="État du compte" />
              <CardBody>
                <AsyncContent query={accounts}>
                  {(list) => <RestrictionsPanel accounts={list} />}
                </AsyncContent>
              </CardBody>
            </Card>
            <Card>
              <CardHeader
                title="Alertes de sécurité"
                action={
                  <ButtonLink to="/app/security" variant="ghost" size="sm">
                    Tout voir
                  </ButtonLink>
                }
              />
              <AsyncContent query={notifications}>
                {(list) => <NotificationList items={list.slice(0, 4)} />}
              </AsyncContent>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
