import { ReceiptText } from 'lucide-react';
import { useCallback, useState } from 'react';
import {
  AsyncContent,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  Pagination,
  SkeletonRows,
} from '@/core/presentation';
import type { Transaction } from '../../domain/entities/transaction';
import { useTransactionHistory } from '../../application/hooks/useTransactions';
import { TransactionFiltersBar, type FilterValue } from '../components/TransactionFilters';
import { TransactionDetailModal, TransactionRow } from '../components/TransactionViews';

const PAGE_SIZE = 10;

export function HistoryPage() {
  const [filters, setFilters] = useState<FilterValue>({});
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const query = useTransactionHistory({ ...filters, page, pageSize: PAGE_SIZE });
  const onFilters = useCallback((v: FilterValue) => {
    setFilters(v);
    setPage(1);
  }, []);

  return (
    <>
      <PageHeader
        title="Historique"
        subtitle="Toutes vos opérations, avec la décision et le motif des agents de sécurité."
      />
      <Card className="mb-4">
        <CardBody>
          <TransactionFiltersBar value={filters} onChange={onFilters} />
        </CardBody>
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
          empty={
            <EmptyState
              title="Aucune opération"
              description="Aucune opération ne correspond à ces critères."
              icon={<ReceiptText className="h-5 w-5" />}
            />
          }
        >
          {(p) => (
            <>
              <ul className="divide-y divide-ink-700" aria-label="Liste des opérations">
                {p.items.map((tx) => (
                  <TransactionRow key={`${tx.id}-${tx.direction}`} tx={tx} onSelect={setSelected} />
                ))}
              </ul>
              <div className="border-t border-ink-700 px-5 py-3">
                <Pagination page={p} onChange={setPage} />
              </div>
            </>
          )}
        </AsyncContent>
      </Card>
      <TransactionDetailModal tx={selected} onClose={() => setSelected(null)} />
    </>
  );
}

/** Dernières opérations (tableau de bord client). */
export function RecentTransactions() {
  const [selected, setSelected] = useState<Transaction | null>(null);
  const query = useTransactionHistory({ page: 1, pageSize: 5 });
  return (
    <Card>
      <CardHeader
        title="Dernières opérations"
        action={
          <ButtonLink to="/app/history" variant="ghost" size="sm">
            Tout voir
          </ButtonLink>
        }
      />
      <AsyncContent
        query={query}
        loading={
          <div className="p-5">
            <SkeletonRows rows={3} />
          </div>
        }
        isEmpty={(p) => p.items.length === 0}
        empty={<EmptyState title="Aucune opération pour le moment" />}
      >
        {(p) => (
          <ul className="divide-y divide-ink-700">
            {p.items.map((tx) => (
              <TransactionRow key={`${tx.id}-${tx.direction}`} tx={tx} onSelect={setSelected} />
            ))}
          </ul>
        )}
      </AsyncContent>
      <TransactionDetailModal tx={selected} onClose={() => setSelected(null)} />
    </Card>
  );
}
