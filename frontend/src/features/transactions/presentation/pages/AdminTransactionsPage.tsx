import { CheckCircle2, Hourglass, RotateCw, XCircle } from 'lucide-react';
import { useCallback, useState } from 'react';
import { errorMessage } from '@/core/domain';
import {
  AsyncContent,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Pagination,
  RiskBadge,
  SkeletonRows,
  StatusBadge,
  TextareaField,
  formatDateTime,
  formatMoney,
  toast,
} from '@/core/presentation';
import type { AdminDecision, Transaction } from '../../domain/entities/transaction';
import { canIntervene } from '../../domain/rules/transaction-rules';
import { useAdminTransactions, useIntervention } from '../../application/hooks/useTransactions';
import { TransactionFiltersBar, type FilterValue } from '../components/TransactionFilters';
import { interventionSchema } from '../forms/transaction.schemas';
import { AIReasonList, TransactionDetailModal } from '../components/TransactionViews';

const DECISION_LABEL: Record<AdminDecision, string> = {
  APPROVE: 'Approuver et exécuter',
  REJECT: 'Rejeter',
  RETRY_ANALYSIS: 'Relancer l’analyse IA',
};

/** Intervention administrative avec confirmation et motif obligatoire (journalisé). */
function InterventionDialog({
  target,
  onClose,
}: {
  target: { tx: Transaction; decision: AdminDecision } | null;
  onClose: () => void;
}) {
  const intervention = useIntervention();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const close = () => {
    setReason('');
    setReasonError(undefined);
    intervention.reset();
    onClose();
  };
  if (!target) return null;
  return (
    <ConfirmDialog
      open
      title={DECISION_LABEL[target.decision]}
      tone={target.decision === 'REJECT' ? 'danger' : 'primary'}
      confirmLabel={DECISION_LABEL[target.decision]}
      loading={intervention.isPending}
      onCancel={close}
      onConfirm={() => {
        const parsed = interventionSchema.safeParse({ reason });
        if (!parsed.success) return setReasonError(parsed.error.issues[0]?.message);
        setReasonError(undefined);
        intervention.mutate(
          { tx: target.tx, decision: target.decision, reason: parsed.data.reason },
          {
            onSuccess: (tx) => {
              toast.success('Intervention enregistrée', `${tx.id} → ${tx.status}`);
              close();
            },
          },
        );
      }}
    >
      <div className="space-y-3 text-sm">
        <p>
          <span className="num font-semibold text-accent">{formatMoney(target.tx.amount)}</span> —{' '}
          {target.tx.holderName ?? ''} → {target.tx.counterparty}
        </p>
        {target.decision === 'APPROVE' && (
          <p className="text-xs text-muted">
            Les contrôles bancaires (statut du compte, solde) seront appliqués avant tout débit.
          </p>
        )}
        <AIReasonList tx={target.tx} />
        <TextareaField
          label="Motif de l’intervention (journalisé)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
          error={reasonError}
        />
        {intervention.isError && (
          <p role="alert" className="text-xs text-danger">
            {errorMessage(intervention.error)}
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}

function AdminTransactionTable({
  items,
  onDecide,
  onSelect,
}: {
  items: readonly Transaction[];
  onDecide: (tx: Transaction, d: AdminDecision) => void;
  onSelect: (tx: Transaction) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] text-left text-sm">
        <caption className="sr-only">Transactions</caption>
        <thead className="text-xs text-muted">
          <tr className="border-b border-ink-700">
            <th className="px-5 py-3 font-medium">Date</th>
            <th className="px-5 py-3 font-medium">Client</th>
            <th className="px-5 py-3 font-medium">Destinataire</th>
            <th className="px-5 py-3 text-right font-medium">Montant</th>
            <th className="px-5 py-3 font-medium">Risque</th>
            <th className="px-5 py-3 font-medium">Statut</th>
            <th className="px-5 py-3 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((tx) => (
            <tr key={tx.id} className="border-b border-ink-700/60 transition-colors hover:bg-ink-800/50">
              <td className="whitespace-nowrap px-5 py-3 text-muted">{formatDateTime(tx.createdAt)}</td>
              <td className="px-5 py-3">
                <button className="text-left font-medium hover:text-accent" onClick={() => onSelect(tx)}>
                  {tx.holderName ?? '—'}
                </button>
                <p className="num text-xs text-muted">{tx.id}</p>
              </td>
              <td className="max-w-[220px] truncate px-5 py-3">{tx.counterparty}</td>
              <td className="num whitespace-nowrap px-5 py-3 text-right font-semibold">
                {formatMoney(tx.amount)}
              </td>
              <td className="px-5 py-3">
                {tx.riskLevel ? (
                  <RiskBadge level={tx.riskLevel} prefix={false} />
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
              <td className="px-5 py-3">
                <StatusBadge status={tx.status} />
              </td>
              <td className="px-5 py-3">
                {canIntervene(tx) ? (
                  <div className="flex justify-end gap-1.5">
                    {tx.status === 'PENDING_ANALYSIS' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onDecide(tx, 'RETRY_ANALYSIS')}
                        aria-label={`Relancer l’analyse de ${tx.id}`}
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => onDecide(tx, 'APPROVE')}
                      aria-label={`Approuver ${tx.id}`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => onDecide(tx, 'REJECT')}
                      aria-label={`Rejeter ${tx.id}`}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <span className="block text-right text-xs text-muted">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminTransactionsPage() {
  const [filters, setFilters] = useState<FilterValue>({});
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<{ tx: Transaction; decision: AdminDecision } | null>(null);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const query = useAdminTransactions({ ...filters, page, pageSize: 12 });
  const onFilters = useCallback((v: FilterValue) => {
    setFilters(v);
    setPage(1);
  }, []);
  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle="Supervision des opérations et intervention humaine sur les dossiers en attente."
      />
      <Card className="mb-4 p-5">
        <TransactionFiltersBar value={filters} onChange={onFilters} />
      </Card>
      <Card>
        <AsyncContent
          query={query}
          loading={
            <div className="p-5">
              <SkeletonRows rows={6} />
            </div>
          }
          isEmpty={(p) => p.items.length === 0}
          empty={<EmptyState title="Aucune transaction" />}
        >
          {(p) => (
            <>
              <AdminTransactionTable
                items={p.items}
                onDecide={(tx, decision) => setTarget({ tx, decision })}
                onSelect={setSelected}
              />
              <div className="border-t border-ink-700 px-5 py-3">
                <Pagination page={p} onChange={setPage} />
              </div>
            </>
          )}
        </AsyncContent>
      </Card>
      <InterventionDialog target={target} onClose={() => setTarget(null)} />
      <TransactionDetailModal tx={selected} onClose={() => setSelected(null)} />
    </>
  );
}

/** Panneau du tableau de bord : transactions en PENDING_ANALYSIS (moteur IA indisponible). */
export function PendingAnalysisPanel() {
  const [target, setTarget] = useState<{ tx: Transaction; decision: AdminDecision } | null>(null);
  const query = useAdminTransactions({ page: 1, pageSize: 5, status: 'PENDING_ANALYSIS' });
  return (
    <Card>
      <CardHeader
        title="En attente d’analyse"
        subtitle="Aucun débit tant que l’analyse n’a pas abouti"
        icon={<Hourglass className="h-4 w-4" />}
      />
      <AsyncContent
        query={query}
        loading={
          <div className="p-5">
            <SkeletonRows rows={2} />
          </div>
        }
        isEmpty={(p) => p.items.length === 0}
        empty={
          <EmptyState
            title="Aucune transaction en attente"
            description="Le moteur IA traite les opérations en temps réel."
          />
        }
      >
        {(p) => (
          <AdminTransactionTable
            items={p.items}
            onDecide={(tx, decision) => setTarget({ tx, decision })}
            onSelect={() => undefined}
          />
        )}
      </AsyncContent>
      <InterventionDialog target={target} onClose={() => setTarget(null)} />
    </Card>
  );
}
