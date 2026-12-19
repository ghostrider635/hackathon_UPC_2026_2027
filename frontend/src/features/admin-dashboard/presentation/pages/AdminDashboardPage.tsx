import { AgentJournal } from '../components/AgentJournal';
import {
  Activity,
  Ban,
  BadgeCheck,
  Bug,
  Gauge,
  Hourglass,
  KeyRound,
  Lock,
  PauseCircle,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AsyncContent,
  Card,
  PageHeader,
  Skeleton,
  StatTile,
  formatMoney,
  formatNumber,
} from '@/core/presentation';
import { IncidentFeed } from '@/features/incidents';
import { PendingAnalysisPanel } from '@/features/transactions';
import { actionSuccessRate, protectionRate } from '../../domain/rules/dashboard-rules';
import { useDashboardCharts, useDashboardStats } from '../../application/hooks/useDashboard';
import { AIHealthCard } from '../components/AIHealthCard';
import {
  AttacksByTypeChart,
  ProtectedFundsChart,
  RiskDistributionChart,
  TransactionsByStatusChart,
} from '../components/DashboardCharts';

const icon = (I: typeof Users) => <I className="h-4 w-4" aria-hidden />;

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 12 }, (_, i) => (
        <Skeleton key={i} className="h-[104px] rounded-card" />
      ))}
    </div>
  );
}

export function AdminDashboardPage() {
  const stats = useDashboardStats();
  const charts = useDashboardCharts(7);
  return (
    <>
      <PageHeader
        title="Tableau de bord"
        subtitle="Vue consolidée de la cyber-résilience RawSecure, actualisée en temps réel."
      />
      <AsyncContent query={stats} loading={<KpiSkeleton />}>
        {(s) => (
          <section
            aria-label="Indicateurs clés"
            className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
          >
            <div className="col-span-2">
              <StatTile
                label="Fonds protégés (équiv. USD)"
                value={formatMoney(s.protectedFunds)}
                hint={`${protectionRate(s)} % des opérations interceptées`}
                icon={icon(Wallet)}
                tone="gold"
              />
            </div>
            <StatTile label="Clients" value={formatNumber(s.clients)} icon={icon(Users)} />
            <StatTile label="Transactions" value={formatNumber(s.transactionsTotal)} icon={icon(Activity)} />
            <StatTile
              label="Autorisées"
              value={formatNumber(s.authorized)}
              icon={icon(BadgeCheck)}
              tone="success"
            />
            <StatTile
              label="Suspendues"
              value={formatNumber(s.suspended)}
              hint={`${s.verificationsPending} vérification(s) en cours`}
              icon={icon(PauseCircle)}
              tone="warning"
            />
            <StatTile label="Rejetées" value={formatNumber(s.rejected)} icon={icon(Ban)} tone="danger" />
            <StatTile
              label="Fraudes confirmées"
              value={formatNumber(s.fraudConfirmed)}
              hint={`${s.verificationsDenied} contestation(s) client`}
              icon={icon(Bug)}
              tone="danger"
            />
            <StatTile
              label="Attaques détectées"
              value={formatNumber(s.attacksDetected)}
              icon={icon(ShieldAlert)}
            />
            <StatTile
              label="Sessions révoquées"
              value={formatNumber(s.sessionsRevoked)}
              icon={icon(KeyRound)}
            />
            <StatTile
              label="Comptes restreints"
              value={formatNumber(s.accountsRestricted)}
              icon={icon(Lock)}
              tone={s.accountsRestricted ? 'warning' : 'default'}
            />
            <StatTile
              label="Incidents ouverts"
              value={`${s.incidentsOpen} / ${s.incidentsTotal}`}
              icon={icon(ShieldCheck)}
              tone={s.incidentsOpen ? 'danger' : 'success'}
            />
            <StatTile
              label="Décisions IA"
              value={formatNumber(s.aiDecisions)}
              hint={`${actionSuccessRate(s)} % de mesures réussies`}
              icon={icon(Gauge)}
            />
            <StatTile
              label="En attente d’analyse"
              value={formatNumber(s.pendingAnalysis)}
              icon={icon(Hourglass)}
              tone={s.pendingAnalysis ? 'warning' : 'default'}
            />
            <AIHealthCard />
          </section>
        )}
      </AsyncContent>

      <AgentJournal />
      <div className="mt-5 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <AsyncContent query={charts} loading={<Skeleton className="h-80 rounded-card" />}>
            {(c) => (
              <div className="grid gap-4 lg:grid-cols-2">
                <TransactionsByStatusChart data={c.transactionsByDay} />
                <ProtectedFundsChart data={c.protectedFunds} />
                <RiskDistributionChart data={c.riskDistribution} />
                <AttacksByTypeChart data={c.attacksByType} />
              </div>
            )}
          </AsyncContent>
          <PendingAnalysisPanel />
        </div>
        <Card className="xl:sticky xl:top-20 xl:self-start">
          <IncidentFeed limit={12} />
        </Card>
      </div>
    </>
  );
}
