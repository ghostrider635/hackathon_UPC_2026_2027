import {
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldQuestion,
  XCircle,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { TRANSACTION_TYPE_LABELS } from '@/core/domain';
import {
  Modal,
  RiskBadge,
  StatusBadge,
  cn,
  formatDateTime,
  formatMoney,
  formatRelative,
} from '@/core/presentation';
import type { Transaction } from '../../domain/entities/transaction';
import { outcomeOf, readableReasons, type OutcomeKind } from '../../domain/rules/transaction-rules';

export function TransactionRow({
  tx,
  onSelect,
  showHolder = false,
}: {
  tx: Transaction;
  onSelect?: (tx: Transaction) => void;
  showHolder?: boolean;
}) {
  const credit = tx.direction === 'CREDIT';
  const blocked = tx.status !== 'EXECUTED' && tx.status !== 'APPROVED';
  const Icon = credit ? ArrowDownLeft : ArrowUpRight;
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect?.(tx)}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-ink-800/70 focus-visible:bg-ink-800 sm:px-5"
      >
        <span
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border',
            credit ? 'border-success/30 bg-success/10 text-success' : 'border-ink-700 bg-ink-800 text-gold',
          )}
          aria-hidden
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{tx.counterparty.split(' · ')[0]}</span>
          <span className="block truncate text-xs text-muted">
            {showHolder && tx.holderName ? `${tx.holderName} · ` : ''}
            {TRANSACTION_TYPE_LABELS[tx.type]} · {formatRelative(tx.createdAt)}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span
            className={cn(
              'num text-sm font-semibold',
              credit ? 'text-success' : blocked ? 'text-muted line-through decoration-1' : 'text-white',
            )}
          >
            {credit ? '+' : '−'}
            {formatMoney(tx.amount)}
          </span>
          <StatusBadge status={tx.status} />
        </span>
      </button>
    </li>
  );
}

const outcomeStyle: Record<OutcomeKind, { icon: typeof CheckCircle2; cls: string }> = {
  executed: { icon: CheckCircle2, cls: 'border-success/40 bg-success/10 text-success' },
  approved: { icon: CheckCircle2, cls: 'border-success/40 bg-success/10 text-success' },
  suspended: { icon: ShieldAlert, cls: 'border-warning/40 bg-warning/10 text-warning' },
  verification: { icon: ShieldQuestion, cls: 'border-gold/40 bg-gold/10 text-gold' },
  rejected: { icon: XCircle, cls: 'border-danger/40 bg-danger/10 text-danger' },
  pending: { icon: Clock, cls: 'border-warning/40 bg-warning/10 text-warning' },
};

export function AIReasonList({ tx }: { tx: Pick<Transaction, 'aiReason' | 'riskLevel' | 'aiDecision'> }) {
  const reasons = readableReasons(tx.aiReason);
  if (reasons.length === 0 && !tx.riskLevel) return null;
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-950 p-3.5">
      <p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted">
        <Bot className="h-4 w-4 text-gold" aria-hidden /> Analyse des agents de sécurité
        {tx.riskLevel && <RiskBadge level={tx.riskLevel} />}
      </p>
      <ul className="space-y-1 text-sm text-neutral-200">
        {reasons.map((r) => (
          <li key={r} className="flex gap-2">
            <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-gold" aria-hidden />
            {r}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TransactionOutcomeCard({ tx, actions }: { tx: Transaction; actions?: ReactNode }) {
  const outcome = outcomeOf(tx);
  const { icon: Icon, cls } = outcomeStyle[outcome.kind];
  return (
    <div className="animate-fade-in space-y-4" role="status" aria-live="polite">
      <div className={cn('flex items-start gap-3 rounded-xl border p-4', cls)}>
        <Icon className="mt-0.5 h-6 w-6 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold text-white">{outcome.title}</p>
          <p className="mt-0.5 text-sm text-neutral-300">{outcome.message}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Montant</dt>
          <dd className="num font-semibold text-gold">{formatMoney(tx.amount)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Référence</dt>
          <dd className="num truncate">{tx.id}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-xs text-muted">Destinataire</dt>
          <dd className="truncate">{tx.counterparty}</dd>
        </div>
      </dl>
      <AIReasonList tx={tx} />
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function TransactionDetailModal({
  tx,
  onClose,
  footer,
}: {
  tx: Transaction | null;
  onClose: () => void;
  footer?: ReactNode;
}) {
  if (!tx) return null;
  const rows: [string, ReactNode][] = [
    ['Statut', <StatusBadge key="s" status={tx.status} />],
    [
      'Montant',
      <span key="m" className="num font-semibold text-gold">
        {formatMoney(tx.amount)}
      </span>,
    ],
    ['Type', TRANSACTION_TYPE_LABELS[tx.type]],
    ['Sens', tx.direction === 'CREDIT' ? 'Crédit (reçu)' : 'Débit (émis)'],
    ['Contrepartie', tx.counterparty],
    ['Compte', tx.accountNumber || tx.accountId],
    ['Canal', tx.channel],
    ['Motif', tx.description ?? '—'],
    ['Décision IA', tx.aiDecision ? <StatusBadge key="d" status={tx.aiDecision} /> : '—'],
    ['Créée le', formatDateTime(tx.createdAt)],
    ['Mise à jour', formatDateTime(tx.updatedAt)],
    [
      'Référence',
      <span key="r" className="num">
        {tx.id}
      </span>,
    ],
  ];
  return (
    <Modal open title="Détail de l’opération" onClose={onClose} footer={footer}>
      <dl className="divide-y divide-ink-700 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted">{k}</dt>
            <dd className="min-w-0 truncate text-right">{v}</dd>
          </div>
        ))}
      </dl>
      {tx.fraudConfirmed && (
        <p className="mt-3 rounded-lg border border-critical/50 bg-critical/15 p-2.5 text-xs text-neutral-200">
          Fraude confirmée par le client.
        </p>
      )}
      <div className="mt-4">
        <AIReasonList tx={tx} />
      </div>
    </Modal>
  );
}
