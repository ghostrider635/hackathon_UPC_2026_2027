import type { ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RISK_LABELS } from '@/core/domain';
import {
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  formatCompactUsd,
  formatMoney,
  formatShortDate,
  useTheme,
  type Theme,
} from '@/core/presentation';
import type { DashboardCharts } from '../../domain/entities/dashboard';
import { attackLabel } from '../../domain/rules/dashboard-rules';

/**
 * Palettes graphiques RAWSECURE : jaune pour la série principale, gris pour le contexte.
 * Validées (séparation daltonisme + contraste ≥ 3:1 sur la surface) pour chaque thème ;
 * en clair, le jaune est assombri car #FFD400 sur blanc serait presque invisible.
 */
const PALETTES: Record<
  Theme,
  Record<'gold' | 'light' | 'mid' | 'grid' | 'axis' | 'surface' | 'raised' | 'text', string>
> = {
  dark: {
    gold: '#FFD400',
    light: '#A3A3A3',
    mid: '#737373',
    grid: '#2A2A2A',
    axis: '#A3A3A3',
    surface: '#141414',
    raised: '#1F1F1F',
    text: '#FFFFFF',
  },
  light: {
    gold: '#9E7E00',
    light: '#5C5C5C',
    mid: '#8C8C8C',
    grid: '#E3E3E3',
    axis: '#595959',
    surface: '#FFFFFF',
    raised: '#FFFFFF',
    text: '#0A0A0A',
  },
};

function useChartTheme() {
  const C = PALETTES[useTheme()];
  const tooltipProps = {
    contentStyle: {
      background: C.raised,
      border: `1px solid ${C.grid}`,
      borderRadius: 10,
      color: C.text,
      fontSize: 12,
      boxShadow: '0 8px 24px -12px rgba(0,0,0,0.25)',
    },
    labelStyle: { color: C.axis, marginBottom: 4 },
    itemStyle: { color: C.text },
    cursor: { fill: 'rgba(255,212,0,0.08)', stroke: C.gold, strokeOpacity: 0.3 },
  } as const;
  const axisProps = {
    stroke: C.grid,
    tick: { fill: C.axis, fontSize: 11 },
    tickLine: false,
    axisLine: false,
  } as const;
  return { C, tooltipProps, axisProps };
}

function ChartCard({
  title,
  subtitle,
  children,
  empty,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  empty: boolean;
}) {
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <CardBody className="h-72">{empty ? <EmptyState title="Pas encore de données" /> : children}</CardBody>
    </Card>
  );
}

export function TransactionsByStatusChart({ data }: { data: DashboardCharts['transactionsByDay'] }) {
  const { C, tooltipProps, axisProps } = useChartTheme();
  const rows = data.map((d) => ({
    label: formatShortDate(d.date),
    Exécutées: d.executed,
    'Bloquées par l’IA': d.suspended + d.rejected,
    'En attente d’analyse': d.pending,
  }));
  return (
    <ChartCard title="Transactions par statut" subtitle="7 derniers jours" empty={data.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke={C.grid} strokeDasharray="3 3" />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis allowDecimals={false} width={32} {...axisProps} />
          <Tooltip {...tooltipProps} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: C.axis }} />
          <Bar dataKey="Exécutées" stackId="s" fill={C.gold} stroke={C.surface} strokeWidth={2} />
          <Bar dataKey="Bloquées par l’IA" stackId="s" fill={C.light} stroke={C.surface} strokeWidth={2} />
          <Bar
            dataKey="En attente d’analyse"
            stackId="s"
            fill={C.mid}
            stroke={C.surface}
            strokeWidth={2}
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function RiskDistributionChart({ data }: { data: DashboardCharts['riskDistribution'] }) {
  const { C, tooltipProps, axisProps } = useChartTheme();
  const rows = data.map((r) => ({ label: RISK_LABELS[r.level], Transactions: r.count }));
  return (
    <ChartCard
      title="Répartition des risques"
      subtitle="Niveau attribué par le fraud_agent"
      empty={data.every((r) => r.count === 0)}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ right: 36 }}>
          <CartesianGrid horizontal={false} stroke={C.grid} strokeDasharray="3 3" />
          <XAxis type="number" allowDecimals={false} {...axisProps} />
          <YAxis type="category" dataKey="label" width={70} {...axisProps} />
          <Tooltip {...tooltipProps} />
          <Bar dataKey="Transactions" fill={C.gold} radius={[0, 4, 4, 0]} barSize={18}>
            <LabelList dataKey="Transactions" position="right" fill={C.text} fontSize={11} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function AttacksByTypeChart({ data }: { data: DashboardCharts['attacksByType'] }) {
  const { C, tooltipProps, axisProps } = useChartTheme();
  const rows = [...data]
    .sort((a, b) => b.count - a.count)
    .map((r) => ({ label: attackLabel(r.type), Incidents: r.count }));
  return (
    <ChartCard
      title="Incidents par type"
      subtitle="Cyberattaques et fraudes détectées"
      empty={rows.length === 0}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ right: 36 }}>
          <CartesianGrid horizontal={false} stroke={C.grid} strokeDasharray="3 3" />
          <XAxis type="number" allowDecimals={false} {...axisProps} />
          <YAxis type="category" dataKey="label" width={118} {...axisProps} />
          <Tooltip {...tooltipProps} />
          <Bar dataKey="Incidents" fill={C.gold} radius={[0, 4, 4, 0]} barSize={16}>
            <LabelList dataKey="Incidents" position="right" fill={C.text} fontSize={11} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function ProtectedFundsChart({ data }: { data: DashboardCharts['protectedFunds'] }) {
  const { C, tooltipProps, axisProps } = useChartTheme();
  const rows = data.map((p) => ({
    label: formatShortDate(p.date),
    minor: p.amount.minor,
    value: formatMoney(p.amount),
  }));
  return (
    <ChartCard
      title="Fonds protégés cumulés"
      subtitle="Montants suspendus ou rejetés, équivalent USD"
      empty={data.length === 0}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows}>
          <defs>
            <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.gold} stopOpacity={0.35} />
              <stop offset="100%" stopColor={C.gold} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={C.grid} strokeDasharray="3 3" />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis width={56} tickFormatter={(v: number) => formatCompactUsd(v)} {...axisProps} />
          <Tooltip
            {...tooltipProps}
            formatter={(_v, _n, item) => [(item.payload as { value: string }).value, 'Fonds protégés']}
          />
          <Area
            type="monotone"
            dataKey="minor"
            stroke={C.gold}
            strokeWidth={2}
            fill="url(#goldFill)"
            activeDot={{ r: 5, stroke: C.surface, strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
