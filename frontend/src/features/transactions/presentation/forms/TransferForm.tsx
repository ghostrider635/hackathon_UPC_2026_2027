import { zodResolver } from '@hookform/resolvers/zod';
import { Send } from 'lucide-react';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import type { AccountStatus, Money } from '@/core/domain';
import { Button, InputField, SelectField, TextareaField, formatMoney } from '@/core/presentation';
import { validateDebit } from '../../domain/rules/transaction-rules';
import { parseAmount, transferSchema, type TransferFormValues } from './transaction.schemas';

export interface SourceAccountOption {
  id: string;
  label: string;
  number: string;
  balance: Money;
  status: AccountStatus;
}

export interface BeneficiaryOption {
  id: string;
  alias: string;
  accountNumber: string;
  currency: Money['currency'];
  isNew: boolean;
}

export interface TransferFormProps {
  accounts: readonly SourceAccountOption[];
  beneficiaries: readonly BeneficiaryOption[];
  submitting?: boolean;
  onSubmit: (values: TransferFormValues, amount: Money, source: SourceAccountOption) => void;
}

export function TransferForm({ accounts, beneficiaries, submitting, onSubmit }: TransferFormProps) {
  const { register, handleSubmit, watch, setError, formState } = useForm<TransferFormValues>({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      accountId: accounts.find((a) => a.status === 'ACTIVE')?.id ?? accounts[0]?.id ?? '',
      beneficiaryId: '',
      amount: '',
      description: '',
    },
  });
  const accountId = watch('accountId');
  const source = accounts.find((a) => a.id === accountId);
  const eligible = useMemo(
    () => beneficiaries.filter((b) => b.currency === source?.balance.currency),
    [beneficiaries, source],
  );

  const submit = handleSubmit((values) => {
    const account = accounts.find((a) => a.id === values.accountId);
    if (!account) return setError('accountId', { message: 'Compte introuvable' });
    const amount = parseAmount(values.amount, account.balance.currency);
    const problem = validateDebit(account, amount);
    if (problem) return setError('amount', { message: problem });
    onSubmit(values, amount, account);
  });

  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-label="Formulaire de virement">
      <SelectField
        label="Compte à débiter"
        {...register('accountId')}
        error={formState.errors.accountId?.message}
        options={accounts.map((a) => ({
          value: a.id,
          label: `${a.label} — ${formatMoney(a.balance)}${a.status !== 'ACTIVE' ? ' (restreint)' : ''}`,
        }))}
      />
      <SelectField
        label="Bénéficiaire"
        placeholder={
          eligible.length ? 'Sélectionnez un bénéficiaire' : 'Aucun bénéficiaire dans cette devise'
        }
        {...register('beneficiaryId')}
        error={formState.errors.beneficiaryId?.message}
        options={eligible.map((b) => ({
          value: b.id,
          label: `${b.alias} · ${b.accountNumber}${b.isNew ? ' (nouveau)' : ''}`,
        }))}
      />
      <InputField
        label={`Montant${source ? ` (${source.balance.currency})` : ''}`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        {...register('amount')}
        error={formState.errors.amount?.message}
        hint={source ? `Solde disponible : ${formatMoney(source.balance)}` : undefined}
      />
      <TextareaField
        label="Motif (facultatif)"
        maxLength={140}
        {...register('description')}
        error={formState.errors.description?.message}
      />
      <Button type="submit" size="lg" fullWidth loading={submitting} icon={<Send className="h-4 w-4" />}>
        Continuer
      </Button>
    </form>
  );
}
