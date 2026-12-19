import { http } from '@/core/infrastructure/http-client';
import { ArrowLeft, History, ShieldQuestion } from 'lucide-react';
import { useEffect, useState } from 'react';
import { errorMessage, type Money } from '@/core/domain';
import {
  AsyncContent,
  Button,
  ButtonLink,
  Card,
  CardBody,
  ConfirmDialog,
  ErrorState,
  PageHeader,
  SkeletonRows,
  formatMoney,
} from '@/core/presentation';
import { RestrictionsPanel, useMyAccounts } from '@/features/accounts';
import { isNewBeneficiary, useBeneficiaries } from '@/features/beneficiaries';
import type { Transaction } from '../../domain/entities/transaction';
import {
  createIdempotencyKey,
  useCreatePayment,
  useCreateTransfer,
} from '../../application/hooks/useTransactions';
import { TransactionOutcomeCard } from '../components/TransactionViews';
import { PaymentForm } from '../forms/PaymentForm';
import { TransferForm, type SourceAccountOption } from '../forms/TransferForm';
import type { PaymentFormValues, TransferFormValues } from '../forms/transaction.schemas';

interface Pending<V> {
  values: V;
  amount: Money;
  source: SourceAccountOption;
  idempotencyKey: string;
  label: string;
}

function PendingRecovery() {
  const [pending, setPending] = useState(() => localStorage.getItem('rawsecure.pending-operation'));
  const [resolved, setResolved] = useState(false);
  useEffect(() => {
    if (!pending) return;
    let alive = true;
    const check = async () => {
      try {
        const { data } = await http().get('/api/client/transactions/recover', { headers: { 'Idempotency-Key': pending } });
        if (data && alive) {
          localStorage.removeItem('rawsecure.pending-operation');
          setResolved(true); setPending(null);
        }
      } catch { /* Leave recovery pending, including after login changes. */ }
    };
    void check();
    const timer = setInterval(() => void check(), 5000);
    return () => { alive = false; clearInterval(timer); };
  }, [pending]);
  if (!pending && !resolved) return null;
  return <div role="status">{resolved ? 'Transaction retrouvée : consultez son statut dans l’historique avant toute nouvelle opération.' : 'Transaction en cours de vérification'} <ButtonLink to="/app/history">Historique</ButtonLink></div>;
}

function ResultActions({ tx, again }: { tx: Transaction; again: () => void }) {
  return (
    <>
      {tx.status === 'PENDING_VERIFICATION' && (
        <ButtonLink to="/app/security" icon={<ShieldQuestion className="h-4 w-4" />}>
          Vérifier maintenant
        </ButtonLink>
      )}
      <Button variant="secondary" onClick={again} icon={<ArrowLeft className="h-4 w-4" />}>
        Nouvelle opération
      </Button>
      <ButtonLink to="/app/history" variant="ghost" icon={<History className="h-4 w-4" />}>
        Historique
      </ButtonLink>
    </>
  );
}

export function TransferPage() {
  const accounts = useMyAccounts();
  const beneficiaries = useBeneficiaries();
  const transfer = useCreateTransfer();
  const [pending, setPending] = useState<Pending<TransferFormValues> | null>(null);
  const [result, setResult] = useState<Transaction | null>(null);

  const confirm = () => {
    if (!pending) return;
    transfer.mutate(
      {
        source: pending.source,
        idempotencyKey: pending.idempotencyKey,
        draft: {
          accountId: pending.values.accountId,
          beneficiaryId: pending.values.beneficiaryId,
          amount: pending.amount,
          description: pending.values.description || null,
        },
      },
      {
        onSuccess: (tx) => {
          setResult(tx);
          setPending(null);
        },
      },
    );
  };
  const reset = () => {
    setResult(null);
    transfer.reset();
  };

  return (
    <>
      <PendingRecovery />
      <PageHeader
        title="Virement"
        subtitle="Chaque virement est analysé par nos agents de sécurité avant tout débit."
      />
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardBody>
            {result ? (
              <TransactionOutcomeCard tx={result} actions={<ResultActions tx={result} again={reset} />} />
            ) : accounts.isPending || beneficiaries.isPending ? (
              <SkeletonRows rows={4} />
            ) : accounts.isError || beneficiaries.isError ? (
              <ErrorState
                error={accounts.error ?? beneficiaries.error}
                onRetry={() => void Promise.all([accounts.refetch(), beneficiaries.refetch()])}
              />
            ) : (
              <TransferForm
                accounts={accounts.data ?? []}
                beneficiaries={(beneficiaries.data ?? [])
                  .filter((b) => b.status === 'ACTIVE')
                  .map((b) => ({
                    id: b.id,
                    alias: b.alias,
                    accountNumber: b.accountNumber,
                    currency: b.currency,
                    isNew: isNewBeneficiary(b),
                  }))}
                submitting={transfer.isPending}
                onSubmit={(values, amount, source) => {
                  const ben = beneficiaries.data?.find((b) => b.id === values.beneficiaryId);
                  setPending({
                    values,
                    amount,
                    source,
                    idempotencyKey: createIdempotencyKey(),
                    label: ben ? `${ben.alias} · ${ben.accountNumber}` : '',
                  });
                }}
              />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-3">
            <p className="text-sm font-medium">Sécurité de vos comptes</p>
            <AsyncContent query={accounts}>{(list) => <RestrictionsPanel accounts={list} />}</AsyncContent>
            <p className="text-xs leading-relaxed text-muted">
              Un virement inhabituel peut être suspendu et nécessiter votre confirmation. Aucun débit n’est
              effectué avant la fin de l’analyse et des contrôles bancaires.
            </p>
          </CardBody>
        </Card>
      </div>
      <ConfirmDialog
        open={pending !== null}
        title="Confirmer le virement"
        confirmLabel="Confirmer et envoyer"
        loading={transfer.isPending}
        onConfirm={confirm}
        onCancel={() => {
          setPending(null);
          transfer.reset();
        }}
      >
        {pending && (
          <div className="space-y-3 text-sm">
            <p className="num text-3xl font-semibold text-accent">{formatMoney(pending.amount)}</p>
            <p>
              <span className="text-muted">Vers :</span> {pending.label}
            </p>
            <p>
              <span className="text-muted">Depuis :</span> {pending.source.label} ({pending.source.number})
            </p>
            {pending.values.description && (
              <p>
                <span className="text-muted">Motif :</span> {pending.values.description}
              </p>
            )}
            {transfer.isError && (
              <p
                role="alert"
                className="rounded-lg border border-danger/40 bg-danger/10 p-2.5 text-xs text-fg/90"
              >
                {errorMessage(transfer.error)}
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}

export function PaymentPage() {
  const accounts = useMyAccounts();
  const payment = useCreatePayment();
  const [pending, setPending] = useState<Pending<PaymentFormValues> | null>(null);
  const [result, setResult] = useState<Transaction | null>(null);

  const confirm = () => {
    if (!pending) return;
    payment.mutate(
      {
        source: pending.source,
        idempotencyKey: pending.idempotencyKey,
        draft: {
          accountId: pending.values.accountId,
          merchant: pending.values.merchant,
          reference: pending.values.reference || null,
          amount: pending.amount,
        },
      },
      {
        onSuccess: (tx) => {
          setResult(tx);
          setPending(null);
        },
      },
    );
  };

  return (
    <>
      <PendingRecovery />
      <PageHeader title="Paiement" subtitle="Réglez vos factures et vos achats en toute sécurité." />
      <Card className="max-w-2xl">
        <CardBody>
          {result ? (
            <TransactionOutcomeCard
              tx={result}
              actions={
                <ResultActions
                  tx={result}
                  again={() => {
                    setResult(null);
                    payment.reset();
                  }}
                />
              }
            />
          ) : (
            <AsyncContent query={accounts} loading={<SkeletonRows rows={4} />}>
              {(list) => (
                <PaymentForm
                  accounts={list}
                  submitting={payment.isPending}
                  onSubmit={(values, amount, source) =>
                    setPending({
                      values,
                      amount,
                      source,
                      idempotencyKey: createIdempotencyKey(),
                      label: values.merchant,
                    })
                  }
                />
              )}
            </AsyncContent>
          )}
        </CardBody>
      </Card>
      <ConfirmDialog
        open={pending !== null}
        title="Confirmer le paiement"
        confirmLabel="Payer"
        loading={payment.isPending}
        onConfirm={confirm}
        onCancel={() => {
          setPending(null);
          payment.reset();
        }}
      >
        {pending && (
          <div className="space-y-3 text-sm">
            <p className="num text-3xl font-semibold text-accent">{formatMoney(pending.amount)}</p>
            <p>
              <span className="text-muted">À :</span> {pending.label}
            </p>
            {pending.values.reference && (
              <p>
                <span className="text-muted">Référence :</span> {pending.values.reference}
              </p>
            )}
            {payment.isError && (
              <p
                role="alert"
                className="rounded-lg border border-danger/40 bg-danger/10 p-2.5 text-xs text-fg/90"
              >
                {errorMessage(payment.error)}
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
