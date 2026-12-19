import { ArrowLeft, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { INCIDENT_STATUSES, STATUS_LABELS, errorMessage, isOneOf, type IncidentStatus } from '@/core/domain';
import {
  AsyncContent,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  RiskBadge,
  SelectField,
  SkeletonRows,
  StatusBadge,
  formatDateTime,
  formatMoney,
  formatRelative,
  toast,
} from '@/core/presentation';
import { actionLabel, agentLabel, incidentTypeLabel } from '../../domain/rules/incident-rules';
import {
  useAgentActions,
  useIncident,
  useIncidents,
  useResolveIncident,
} from '../../application/hooks/useIncidents';
import { IncidentFeed, Timeline } from '../components/IncidentWidgets';

const loading = (
  <div className="p-5">
    <SkeletonRows rows={5} />
  </div>
);

export function IncidentsPage() {
  const [status, setStatus] = useState<IncidentStatus | undefined>(undefined);
  const incidents = useIncidents(status);
  return (
    <>
      <PageHeader
        title="Incidents"
        subtitle="Dossiers ouverts par les agents de sécurité et leur état de confinement."
      />
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <div className="border-b border-ink-700 p-4 sm:max-w-xs">
            <SelectField
              label="Statut"
              value={status ?? ''}
              onChange={(e) =>
                setStatus(isOneOf(INCIDENT_STATUSES, e.target.value) ? e.target.value : undefined)
              }
              placeholder="Tous"
              options={INCIDENT_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
            />
          </div>
          <AsyncContent
            query={incidents}
            loading={loading}
            isEmpty={(l) => l.length === 0}
            empty={<EmptyState title="Aucun incident" icon={<ShieldCheck className="h-5 w-5" />} />}
          >
            {(list) => (
              <ul className="divide-y divide-ink-700">
                {list.map((i) => (
                  <li key={i.id}>
                    <Link
                      to={`/admin/incidents/${encodeURIComponent(i.id)}`}
                      className="flex flex-wrap items-center gap-3 px-5 py-4 transition-colors hover:bg-ink-800/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          <span className="num text-accent">{i.id}</span> {incidentTypeLabel(i.type)}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {i.userName ?? 'Source externe'} · {formatRelative(i.createdAt)} · {i.actionsCount}{' '}
                          action(s)
                        </p>
                      </div>
                      <RiskBadge level={i.severity} prefix={false} />
                      <StatusBadge status={i.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </AsyncContent>
        </Card>
        <Card className="xl:self-start">
          <IncidentFeed limit={15} />
        </Card>
      </div>
    </>
  );
}

export function IncidentDetailPage() {
  const { id = '' } = useParams();
  const query = useIncident(id);
  const resolve = useResolveIncident();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <ButtonLink
        to="/admin/incidents"
        variant="ghost"
        size="sm"
        icon={<ArrowLeft className="h-4 w-4" />}
        className="mb-3"
      >
        Incidents
      </ButtonLink>
      <AsyncContent query={query} loading={loading}>
        {(d) => (
          <>
            <PageHeader
              title={`Incident ${d.incident.id}`}
              subtitle={`${incidentTypeLabel(d.incident.type)} · ouvert le ${formatDateTime(d.incident.createdAt)}${d.incident.userName ? ` · ${d.incident.userName}` : ''}`}
              actions={
                <>
                  <RiskBadge level={d.incident.severity} />
                  <StatusBadge status={d.incident.status} />
                  {d.incident.status !== 'RESOLVED' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => setConfirm(true)}
                    >
                      Marquer résolu
                    </Button>
                  )}
                </>
              }
            />
            <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
              <Card>
                <CardHeader title="Chronologie" subtitle="Événement → analyse → action → vérification" />
                <CardBody>
                  <Timeline entries={d.timeline} />
                </CardBody>
              </Card>
              <div className="space-y-4">
                {d.incident.aiReason && (
                  <Card>
                    <CardHeader title="Synthèse des agents" />
                    <CardBody className="text-sm text-fg/80">{d.incident.aiReason}</CardBody>
                  </Card>
                )}
                {d.transaction && (
                  <Card>
                    <CardHeader title="Transaction liée" />
                    <CardBody className="space-y-1 text-sm">
                      <p className="num text-xl font-semibold text-accent">
                        {formatMoney(d.transaction.amount)}
                      </p>
                      <p>
                        {d.transaction.holderName ?? ''} → {d.transaction.counterparty}
                      </p>
                      <StatusBadge status={d.transaction.status} />
                    </CardBody>
                  </Card>
                )}
                <Card>
                  <CardHeader title="Mesures de protection" subtitle={`${d.actions.length} action(s)`} />
                  {d.actions.length === 0 ? (
                    <EmptyState title="Aucune mesure" />
                  ) : (
                    <ul className="divide-y divide-ink-700">
                      {d.actions.map((a) => (
                        <li key={a.id} className="flex items-start gap-3 px-5 py-3">
                          {a.status === 'SUCCESS' ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                          ) : (
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium">{actionLabel(a.actionType)}</p>
                            <p className="truncate text-xs text-muted">
                              {agentLabel(a.agent)} · {a.targetType} {a.targetId}
                            </p>
                            <p className="text-xs text-fg/80">{a.message}</p>
                          </div>
                          <StatusBadge status={a.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </div>
            <ConfirmDialog
              open={confirm}
              title="Résoudre l’incident"
              confirmLabel="Marquer résolu"
              loading={resolve.isPending}
              onCancel={() => setConfirm(false)}
              onConfirm={() =>
                resolve.mutate(d.incident, {
                  onSuccess: () => {
                    toast.success('Incident résolu');
                    setConfirm(false);
                  },
                  onError: (e) => toast.error('Échec', errorMessage(e)),
                })
              }
            >
              <p className="text-sm text-fg/80">
                Les restrictions appliquées aux comptes restent en place jusqu’à une revue manuelle.
              </p>
            </ConfirmDialog>
          </>
        )}
      </AsyncContent>
    </>
  );
}

export function AgentActionsPage() {
  const actions = useAgentActions(100);
  return (
    <>
      <PageHeader
        title="Actions des agents"
        subtitle="Historique des mesures de protection exécutées par la banque à la demande des agents IA."
      />
      <Card>
        <AsyncContent
          query={actions}
          loading={loading}
          isEmpty={(l) => l.length === 0}
          empty={<EmptyState title="Aucune action" />}
        >
          {(list) => (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-sm">
                <caption className="sr-only">Historique des mesures de protection</caption>
                <thead className="text-xs text-muted">
                  <tr className="border-b border-ink-700">
                    <th className="px-5 py-3 font-medium">Date</th>
                    <th className="px-5 py-3 font-medium">Agent</th>
                    <th className="px-5 py-3 font-medium">Action</th>
                    <th className="px-5 py-3 font-medium">Cible</th>
                    <th className="px-5 py-3 font-medium">Incident</th>
                    <th className="px-5 py-3 font-medium">Résultat</th>
                    <th className="px-5 py-3 font-medium">Vérifiée</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((a) => (
                    <tr
                      key={a.id}
                      className="border-b border-ink-700/60 transition-colors hover:bg-ink-800/50"
                    >
                      <td className="whitespace-nowrap px-5 py-3 text-muted">
                        {formatDateTime(a.createdAt)}
                      </td>
                      <td className="px-5 py-3">{agentLabel(a.agent)}</td>
                      <td className="px-5 py-3">
                        <p className="font-medium">{actionLabel(a.actionType)}</p>
                        {a.status === 'FAILED' && <p className="text-xs text-danger">{a.message}</p>}
                      </td>
                      <td className="num px-5 py-3 text-xs text-muted">
                        {a.targetType} · {a.targetId}
                      </td>
                      <td className="px-5 py-3">
                        <Link
                          to={`/admin/incidents/${encodeURIComponent(a.incidentId)}`}
                          className="num text-accent hover:text-accent-soft"
                        >
                          {a.incidentId}
                        </Link>
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-5 py-3">
                        {a.verified ? <Badge tone="success">Oui</Badge> : <Badge tone="neutral">Non</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AsyncContent>
      </Card>
    </>
  );
}
