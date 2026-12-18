/** Projection des enregistrements simulés vers les DTO JSON du contrat d'API. */
import { accountById, userById } from './engine';
import type {
  AccountRec,
  ActionRec,
  BeneficiaryRec,
  DecisionRec,
  IncidentRec,
  MockDb,
  SessionRec,
  TxRec,
  UserRec,
  VerificationRec,
} from './types';

export const userDto = (u: UserRec) => ({
  id: u.id,
  full_name: u.full_name,
  email: u.email,
  username: u.username,
  role: u.role,
  status: u.status,
  country: u.country,
  city: u.city,
  phone: u.phone,
  created_at: u.created_at,
});

export const accountDto = (a: AccountRec) => ({
  id: a.id,
  account_number: a.account_number,
  label: a.label,
  balance: a.balance,
  currency: a.currency,
  status: a.status,
  risk_level: a.risk_level,
  updated_at: a.updated_at,
});

export function txDto(db: MockDb, t: TxRec, viewerAccountIds?: Set<string>) {
  const acc = accountById(db, t.account_id);
  const holder = acc ? userById(db, acc.user_id) : undefined;
  const isCredit = viewerAccountIds !== undefined && !viewerAccountIds.has(t.account_id);
  return {
    id: t.id,
    account_id: t.account_id,
    account_number: acc?.account_number ?? '',
    beneficiary_id: t.beneficiary_id,
    counterparty: isCredit
      ? `${holder?.full_name ?? 'Client RawSecure'} · ${acc?.account_number ?? ''}`
      : t.counterparty,
    description: t.description,
    amount: t.amount,
    currency: t.currency,
    transaction_type: t.transaction_type,
    channel: t.channel,
    direction: isCredit ? 'CREDIT' : 'DEBIT',
    status: t.status,
    risk_level: t.risk_level,
    ai_decision: t.ai_decision,
    ai_reason: t.ai_reason,
    incident_id: t.incident_id,
    fraud_confirmed: t.fraud_confirmed,
    holder_name: holder?.full_name ?? null,
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}

export function beneficiaryDto(db: MockDb, b: BeneficiaryRec) {
  const acc = accountById(db, b.beneficiary_account_id);
  return {
    id: b.id,
    alias: b.alias,
    account_number: acc?.account_number ?? '',
    holder_name: acc ? (userById(db, acc.user_id)?.full_name ?? '') : '',
    currency: acc?.currency ?? 'USD',
    status: b.status,
    created_at: b.created_at,
  };
}

export const sessionDto = (s: SessionRec, currentId: string | null) => ({
  id: s.id,
  ip_address: s.ip_address,
  device_id: s.device_id,
  device_label: s.device_label,
  country: s.country,
  status: s.status,
  created_at: s.created_at,
  expires_at: s.expires_at,
  revoked_at: s.revoked_at,
  current: s.id === currentId,
});

export function verificationDto(db: MockDb, v: VerificationRec) {
  const t = db.transactions.find((x) => x.id === v.transaction_id);
  return {
    id: v.id,
    transaction_id: v.transaction_id,
    incident_id: v.incident_id,
    status: v.status,
    expires_at: v.expires_at,
    responded_at: v.responded_at,
    created_at: v.created_at,
    transaction: t
      ? {
          id: t.id,
          amount: t.amount,
          currency: t.currency,
          counterparty: t.counterparty,
          transaction_type: t.transaction_type,
          status: t.status,
          ai_reason: t.ai_reason,
          created_at: t.created_at,
        }
      : null,
  };
}

export function incidentDto(db: MockDb, i: IncidentRec) {
  return {
    ...i,
    user_name: userById(db, i.user_id)?.full_name ?? null,
    actions_count: db.actions.filter((a) => a.incident_id === i.id).length,
  };
}

export const actionDto = (a: ActionRec) => ({
  id: a.id,
  incident_id: a.incident_id,
  agent_name: a.agent_name,
  action_type: a.action_type,
  target_type: a.target_type,
  target_id: a.target_id,
  reason: a.reason,
  status: a.status,
  verified: a.verified,
  message: a.message,
  error_code: a.error_code,
  target_state: a.target_state,
  created_at: a.created_at,
  verified_at: a.verified_at,
});

export function decisionDto(db: MockDb, d: DecisionRec) {
  const results = d.incident_id
    ? db.actions
        .filter(
          (a) =>
            a.incident_id === d.incident_id &&
            d.recommended_actions.includes(a.action_type) &&
            a.created_at >= d.created_at.slice(0, 19),
        )
        .map((a) => ({ action_id: a.id, action_type: a.action_type, status: a.status, verified: a.verified }))
    : [];
  return { ...d, results };
}
