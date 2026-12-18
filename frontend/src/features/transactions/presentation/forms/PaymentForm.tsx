import { zodResolver } from '@hookform/resolvers/zod';
import { CreditCard } from 'lucide-react';
import { useForm } from 'react-hook-form';
import type { Money } from '@/core/domain';
import { Button, InputField, SelectField, formatMoney } from '@/core/presentation';
import { validateDebit } from '../../domain/rules/transaction-rules';
import type { SourceAccountOption } from './TransferForm';
import { parseAmount, paymentSchema, type PaymentFormValues } from './transaction.schemas';

export const FREQUENT_BILLERS = [
  'SNEL – facture électricité',
  'REGIDESO – facture eau',
  'Supermarché Kin Plaza',
  'Université de Kinshasa – frais académiques',
  'Pharmacie du Boulevard',
] as const;

export function PaymentForm({
  accounts,
  submitting,
  onSubmit,
}: {
  accounts: readonly SourceAccountOption[];
  submitting?: boolean;
  onSubmit: (values: PaymentFormValues, amount: Money, source: SourceAccountOption) => void;
}) {
  const { register, handleSubmit, watch, setValue, setError, formState } = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      accountId: accounts.find((a) => a.status === 'ACTIVE')?.id ?? accounts[0]?.id ?? '',
      merchant: '',
      reference: '',
      amount: '',
    },
  });
  const source = accounts.find((a) => a.id === watch('accountId'));
  const submit = handleSubmit((values) => {
    const account = accounts.find((a) => a.id === values.accountId);
    if (!account) return setError('accountId', { message: 'Compte introuvable' });
    const amount = parseAmount(values.amount, account.balance.currency);
    const problem = validateDebit(account, amount);
    if (problem) return setError('amount', { message: problem });
    onSubmit(values, amount, account);
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-label="Formulaire de paiement">
      <SelectField
        label="Compte à débiter"
        {...register('accountId')}
        error={formState.errors.accountId?.message}
        options={accounts.map((a) => ({ value: a.id, label: `${a.label} — ${formatMoney(a.balance)}` }))}
      />
      <div className="space-y-2">
        <InputField
          label="Payer à"
          list="billers"
          placeholder="Fournisseur, commerçant…"
          {...register('merchant')}
          error={formState.errors.merchant?.message}
        />
        <datalist id="billers">
          {FREQUENT_BILLERS.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
        <div className="flex flex-wrap gap-1.5">
          {FREQUENT_BILLERS.slice(0, 3).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setValue('merchant', b, { shouldValidate: true })}
              className="rounded-full border border-ink-700 bg-ink-800 px-2.5 py-1 text-[11px] text-neutral-300 transition-colors hover:border-gold/60 hover:text-gold"
            >
              {b.split(' –')[0]}
            </button>
          ))}
        </div>
      </div>
      <InputField
        label="Référence (facultatif)"
        placeholder="N° de facture, contrat…"
        {...register('reference')}
        error={formState.errors.reference?.message}
      />
      <InputField
        label={`Montant${source ? ` (${source.balance.currency})` : ''}`}
        inputMode="decimal"
        placeholder="0,00"
        {...register('amount')}
        error={formState.errors.amount?.message}
        hint={source ? `Solde disponible : ${formatMoney(source.balance)}` : undefined}
      />
      <Button
        type="submit"
        size="lg"
        fullWidth
        loading={submitting}
        icon={<CreditCard className="h-4 w-4" />}
      >
        Continuer
      </Button>
    </form>
  );
}
