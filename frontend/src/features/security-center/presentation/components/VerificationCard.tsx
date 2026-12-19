import { Clock, ShieldCheck, ShieldX } from 'lucide-react';
import { useState } from 'react';
import { zPassword } from '@/core/application/validation';
import { errorMessage, explainReasons } from '@/core/domain';
import {
  Button,
  ConfirmDialog,
  InputField,
  StatusBadge,
  cn,
  formatDateTime,
  formatMoney,
  toast,
} from '@/core/presentation';
import type { ClientResponse, VerificationRequest } from '../../domain/entities/security';
import { formatCountdown, isActionable } from '../../domain/rules/security-rules';
import { useCountdown, useRespondVerification } from '../../application/hooks/useSecurity';

function Countdown({ expiresAt }: { expiresAt: Date }) {
  const left = useCountdown(expiresAt);
  const urgent = left < 120;
  return (
    <span
      className={cn(
        'num inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        urgent ? 'border-danger/50 text-danger' : 'border-gold/40 text-accent',
      )}
      role="timer"
      aria-label={`Expire dans ${formatCountdown(left)}`}
    >
      <Clock className="h-3.5 w-3.5" aria-hidden />
      {left > 0 ? formatCountdown(left) : 'Expirée'}
    </span>
  );
}

const stepUpPassword = zPassword('Saisissez votre mot de passe pour continuer');

/** Vérification renforcée : le client ressaisit son mot de passe avant de répondre. */
function StepUpDialog({
  request,
  response,
  onClose,
}: {
  request: VerificationRequest;
  response: ClientResponse;
  onClose: () => void;
}) {
  const respond = useRespondVerification();
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const deny = response === 'DENIED';
  return (
    <ConfirmDialog
      open
      title={deny ? 'Contester l’opération' : 'Confirmer l’opération'}
      tone={deny ? 'danger' : 'primary'}
      confirmLabel={deny ? 'Je conteste' : 'Je confirme'}
      loading={respond.isPending}
      onCancel={onClose}
      onConfirm={() => {
        const parsed = stepUpPassword.safeParse(password);
        if (!parsed.success) return setPasswordError(parsed.error.issues[0]?.message);
        setPasswordError(undefined);
        respond.mutate(
          { request, response, password: parsed.data },
          {
            onSuccess: () => {
              if (deny)
                toast.warning(
                  'Contestation enregistrée',
                  'L’opération est annulée et votre compte est sécurisé.',
                );
              else
                toast.success(
                  'Confirmation enregistrée',
                  'La décision finale dépend aussi de l’état de sécurité de votre compte.',
                );
              onClose();
            },
          },
        );
      }}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
        }}
      >
        <p className="text-sm text-fg/80">
          {deny
            ? 'Vous déclarez ne pas être à l’origine de cette opération. Elle sera annulée et nos agents renforceront la protection de votre compte.'
            : 'Vous confirmez être à l’origine de cette opération.'}
        </p>
        <InputField
          label="Mot de passe (vérification d’identité)"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={passwordError}
        />
        {respond.isError && (
          <p role="alert" className="text-xs text-danger">
            {errorMessage(respond.error)}
          </p>
        )}
      </form>
    </ConfirmDialog>
  );
}

export function VerificationCard({ request }: { request: VerificationRequest }) {
  const [response, setResponse] = useState<ClientResponse | null>(null);
  const tx = request.transaction;
  const reasons = explainReasons(tx?.aiReason);
  const actionable = isActionable(request);
  return (
    <article
      className={cn(
        'rounded-card border bg-ink-900 p-5',
        actionable ? 'border-gold/50 shadow-glow' : 'border-ink-700',
      )}
      aria-label={`Vérification ${request.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted">Opération à vérifier · {formatDateTime(request.createdAt)}</p>
          <p className="num mt-1 text-2xl font-semibold text-accent">{tx ? formatMoney(tx.amount) : '—'}</p>
          <p className="mt-0.5 text-sm">{tx?.counterparty}</p>
        </div>
        {actionable ? <Countdown expiresAt={request.expiresAt} /> : <StatusBadge status={request.status} />}
      </div>
      {reasons.length > 0 && (
        <div className="mt-3 rounded-lg border border-ink-700 bg-ink-950 p-3 text-xs text-fg/80">
          <p className="mb-1 font-medium text-muted">Pourquoi nous vous demandons de confirmer :</p>
          <ul className="space-y-0.5">
            {reasons.map((r) => (
              <li key={r.text} className="flex gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold" aria-hidden />
                {r.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      {actionable && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Button onClick={() => setResponse('CONFIRMED')} icon={<ShieldCheck className="h-4 w-4" />}>
            C’est bien moi
          </Button>
          <Button
            variant="danger"
            onClick={() => setResponse('DENIED')}
            icon={<ShieldX className="h-4 w-4" />}
          >
            Je conteste
          </Button>
        </div>
      )}
      {response && <StepUpDialog request={request} response={response} onClose={() => setResponse(null)} />}
    </article>
  );
}
