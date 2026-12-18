import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  STATUS_LABELS,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  isOneOf,
  type TransactionStatus,
  type TransactionType,
} from '@/core/domain';
import { InputField, SelectField } from '@/core/presentation';
import { searchSchema } from '../forms/transaction.schemas';

export interface FilterValue {
  status?: TransactionStatus | undefined;
  type?: TransactionType | undefined;
  search?: string | undefined;
}

/** Filtres de l'historique ; la recherche est temporisée (300 ms). */
export function TransactionFiltersBar({
  value,
  onChange,
}: {
  value: FilterValue;
  onChange: (v: FilterValue) => void;
}) {
  const [search, setSearch] = useState(value.search ?? '');
  useEffect(() => {
    const t = setTimeout(() => {
      // Seule une recherche nettoyée et valide est transmise ; sinon on n'envoie rien au backend.
      const parsed = searchSchema.safeParse(search);
      const clean = parsed.success ? parsed.data : '';
      if ((value.search ?? '') !== clean) onChange({ ...value, search: clean || undefined });
    }, 300);
    return () => clearTimeout(t);
  }, [search, value, onChange]);

  return (
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
      <InputField
        label="Rechercher"
        placeholder="Bénéficiaire, motif, référence…"
        value={search}
        maxLength={80}
        error={searchSchema.safeParse(search).error?.issues[0]?.message}
        onChange={(e) => setSearch(e.target.value)}
        trailing={<Search className="mr-1 h-4 w-4 text-muted" aria-hidden />}
      />
      <SelectField
        label="Statut"
        value={value.status ?? ''}
        onChange={(e) =>
          onChange({
            ...value,
            status: isOneOf(TRANSACTION_STATUSES, e.target.value) ? e.target.value : undefined,
          })
        }
        placeholder="Tous les statuts"
        options={TRANSACTION_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
      />
      <SelectField
        label="Type"
        value={value.type ?? ''}
        onChange={(e) =>
          onChange({
            ...value,
            type: isOneOf(TRANSACTION_TYPES, e.target.value) ? e.target.value : undefined,
          })
        }
        placeholder="Tous les types"
        options={TRANSACTION_TYPES.map((t) => ({ value: t, label: TRANSACTION_TYPE_LABELS[t] }))}
      />
    </div>
  );
}
