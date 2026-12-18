import { Mail, MapPin, UserRound } from 'lucide-react';
import {
  AsyncContent,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  RiskBadge,
  StatusBadge,
  formatDateTime,
} from '@/core/presentation';
import { initials, useCurrentUser } from '@/features/auth';
import { worstRisk } from '../../domain/rules/account-rules';
import { useMyAccounts } from '../../application/hooks/useAccounts';
import { AccountCardSkeleton } from '../components/AccountCards';
import { RestrictionsPanel } from '../components/RestrictionsPanel';

export function ProfilePage() {
  const user = useCurrentUser();
  const accounts = useMyAccounts();
  return (
    <>
      <PageHeader
        title="Profil"
        subtitle="Votre identité, l’état de vos comptes et les restrictions de sécurité."
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardBody className="flex items-center gap-4">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-full bg-gold text-lg font-bold text-ink-950"
              aria-hidden
            >
              {user ? initials(user.fullName) : <UserRound />}
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{user?.fullName}</p>
              <p className="flex items-center gap-1.5 truncate text-sm text-muted">
                <Mail className="h-3.5 w-3.5" aria-hidden /> {user?.email}
              </p>
              <p className="flex items-center gap-1.5 text-sm text-muted">
                <MapPin className="h-3.5 w-3.5" aria-hidden /> {user?.city ? `${user.city}, ` : ''}
                {user?.country}
              </p>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Restrictions de sécurité"
            subtitle="Mesures appliquées par les agents de protection"
          />
          <CardBody>
            <AsyncContent query={accounts} loading={<AccountCardSkeleton />}>
              {(list) => <RestrictionsPanel accounts={list} />}
            </AsyncContent>
          </CardBody>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title="État des comptes" />
        <CardBody className="overflow-x-auto p-0">
          <AsyncContent query={accounts}>
            {(list) => (
              <table className="w-full min-w-[560px] text-left text-sm">
                <caption className="sr-only">État des comptes</caption>
                <thead className="text-xs text-muted">
                  <tr className="border-b border-ink-700">
                    <th className="px-5 py-3 font-medium">Compte</th>
                    <th className="px-5 py-3 font-medium">Statut</th>
                    <th className="px-5 py-3 font-medium">Niveau de risque</th>
                    <th className="px-5 py-3 font-medium">Dernière mise à jour</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((a) => (
                    <tr key={a.id} className="border-b border-ink-700/60 last:border-0">
                      <td className="px-5 py-3">
                        <p className="font-medium">{a.label}</p>
                        <p className="num text-xs text-muted">{a.number}</p>
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-5 py-3">
                        <RiskBadge level={a.riskLevel} prefix={false} />
                      </td>
                      <td className="px-5 py-3 text-muted">{formatDateTime(a.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4} className="px-5 py-3 text-xs text-muted">
                      Niveau de risque global : <RiskBadge level={worstRisk(list)} prefix={false} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </AsyncContent>
        </CardBody>
      </Card>
    </>
  );
}
