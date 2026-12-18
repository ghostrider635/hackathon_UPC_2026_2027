import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { errorMessage } from '@/core/domain';
import {
  AsyncContent,
  Badge,
  Button,
  Card,
  EmptyState,
  InputField,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusBadge,
  formatDateTime,
  toast,
} from '@/core/presentation';
import { isNewBeneficiary } from '../../domain/rules/beneficiary-rules';
import { useAddBeneficiary, useBeneficiaries } from '../../application/hooks/useBeneficiaries';
import { beneficiarySchema, type BeneficiaryForm } from '../forms/beneficiary.schema';

function AddBeneficiaryModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const add = useAddBeneficiary();
  const { register, handleSubmit, reset, formState } = useForm<BeneficiaryForm>({
    resolver: zodResolver(beneficiarySchema),
    defaultValues: { alias: '', accountNumber: '' },
  });
  const close = () => {
    reset();
    add.reset();
    onClose();
  };
  const onSubmit = handleSubmit((v) =>
    add.mutate(v, {
      onSuccess: (b) => {
        toast.success('Bénéficiaire ajouté', `${b.alias} · ${b.holderName}`);
        close();
      },
    }),
  );
  return (
    <Modal
      open={open}
      title="Ajouter un bénéficiaire"
      onClose={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Annuler
          </Button>
          <Button onClick={() => void onSubmit()} loading={add.isPending}>
            Ajouter
          </Button>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <InputField
          label="Nom du bénéficiaire"
          {...register('alias')}
          error={formState.errors.alias?.message}
        />
        <InputField
          label="Numéro de compte RawSecure"
          placeholder="RS-CD-1002-523662-USD"
          {...register('accountNumber')}
          error={formState.errors.accountNumber?.message}
        />
        <p className="rounded-lg border border-gold/20 bg-gold/5 p-3 text-xs text-accent-soft">
          Par sécurité, les virements vers un nouveau bénéficiaire font l’objet d’une analyse renforcée
          pendant 24 h.
        </p>
        {add.isError && (
          <p role="alert" className="text-xs text-danger">
            {errorMessage(add.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}

export function BeneficiariesPage() {
  const query = useBeneficiaries();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader
        title="Bénéficiaires"
        subtitle="Les comptes vers lesquels vous pouvez effectuer des virements."
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>
            Ajouter
          </Button>
        }
      />
      <Card>
        <AsyncContent
          query={query}
          isEmpty={(l) => l.length === 0}
          empty={
            <EmptyState
              title="Aucun bénéficiaire"
              description="Ajoutez un bénéficiaire pour effectuer votre premier virement."
              icon={<UserRound className="h-5 w-5" />}
            />
          }
          loading={
            <div className="p-5">
              <SkeletonRows />
            </div>
          }
        >
          {(list) => (
            <ul className="divide-y divide-ink-700">
              {list.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-ink-700 bg-ink-800 text-sm font-semibold text-accent"
                    aria-hidden
                  >
                    {b.alias.charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{b.alias}</p>
                    <p className="num truncate text-xs text-muted">
                      {b.holderName} · {b.accountNumber}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isNewBeneficiary(b) && <Badge tone="gold">Nouveau · analyse renforcée</Badge>}
                    <Badge tone="neutral" dot={false}>
                      {b.currency}
                    </Badge>
                    <StatusBadge status={b.status === 'ACTIVE' ? 'ACTIVE' : 'EXPIRED'} />
                    <span className="hidden text-xs text-muted sm:inline">
                      Ajouté le {formatDateTime(b.createdAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </AsyncContent>
      </Card>
      <AddBeneficiaryModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
