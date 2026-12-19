/**
 * Enregistrements du backend simulé, au format JSON du contrat d'API (snake_case).
 * Les repositories mock valident ces données avec les mêmes schémas Zod que les repositories HTTP.
 */
export type Iso = string;
export type Cur = 'USD' | 'CDF';
export type Risk = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface UserRec {
  id: string;
  full_name: string;
  email: string;
  username: string;
  password: string; // mock uniquement : un vrai backend stocke un hachage bcrypt/Argon2
  role: 'CLIENT' | 'ADMIN';
  status: 'ACTIVE' | 'DISABLED';
  country: string;
  city: string;
  phone: string;
  /** Dernier échange de carte SIM signalé par l'opérateur (démo). */
  sim_changed_at?: Iso | null;
  created_at: Iso;
}

export interface AccountRec {
  id: string;
  user_id: string;
  account_number: string;
  label: string;
  balance: string;
  currency: Cur;
  status: 'ACTIVE' | 'RESTRICTED' | 'BLOCKED';
  risk_level: Risk;
  updated_at: Iso;
}

export interface BeneficiaryRec {
  id: string;
  user_id: string;
  beneficiary_account_id: string;
  alias: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: Iso;
}

export interface TxRec {
  id: string;
  account_id: string;
  beneficiary_id: string | null;
  session_id: string | null;
  counterparty: string;
  description: string | null;
  amount: string;
  currency: Cur;
  transaction_type: 'TRANSFER' | 'PAYMENT';
  channel: 'WEB' | 'MOBILE' | 'AGENCE';
  status: 'PENDING_ANALYSIS' | 'APPROVED' | 'EXECUTED' | 'SUSPENDED' | 'REJECTED' | 'PENDING_VERIFICATION';
  risk_level: Risk | null;
  ai_decision: 'ALLOW' | 'SUSPEND' | 'REJECT' | 'VERIFY' | null;
  ai_reason: string | null;
  idempotency_key: string;
  incident_id: string | null;
  fraud_confirmed: boolean;
  created_at: Iso;
  updated_at: Iso;
}

export interface SessionRec {
  id: string;
  user_id: string;
  token: string;
  ip_address: string;
  device_id: string;
  device_label: string;
  country: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  created_at: Iso;
  expires_at: Iso;
  revoked_at: Iso | null;
}

export interface NotificationRec {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'INFO' | 'SECURITY' | 'TRANSACTION' | 'VERIFICATION' | 'ADMIN' | 'ESCALATION';
  is_read: boolean;
  created_at: Iso;
}

export interface VerificationRec {
  id: string;
  user_id: string;
  transaction_id: string;
  incident_id: string | null;
  status: 'PENDING' | 'CONFIRMED' | 'DENIED' | 'EXPIRED';
  expires_at: Iso;
  responded_at: Iso | null;
  created_at: Iso;
}

export interface IncidentRec {
  id: string;
  user_id: string | null;
  transaction_id: string | null;
  session_id: string | null;
  incident_type: string;
  severity: Risk;
  status: 'OPEN' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED' | 'ESCALATED';
  ai_reason: string | null;
  created_at: Iso;
  resolved_at: Iso | null;
}

export interface ActionRec {
  id: string;
  incident_id: string;
  agent_name: string;
  action_type: string;
  target_type: string;
  target_id: string;
  reason: string | null;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  verified: boolean;
  message: string;
  error_code: string | null;
  target_state: string | null;
  idempotency_key: string;
  created_at: Iso;
  verified_at: Iso | null;
}

export interface EventRec {
  id: string;
  user_id: string | null;
  session_id: string | null;
  incident_id: string | null;
  event_type: string;
  ip_address: string;
  device_id: string | null;
  country: string;
  details: string;
  severity: Risk;
  created_at: Iso;
}

export interface DecisionRec {
  id: string;
  created_at: Iso;
  agent: string;
  incident_id: string | null;
  subject_type: 'TRANSACTION' | 'SECURITY_EVENT' | 'ACTION_RESULT' | 'CLIENT_RESPONSE';
  subject_id: string;
  decision: string;
  threat_type: string | null;
  risk_level: Risk;
  reason: string;
  recommended_actions: string[];
}

export interface RateLimitRec {
  ip_address: string;
  reason: string;
  created_by: string;
  expires_at: Iso;
}

export interface MockDb {
  version: number;
  users: UserRec[];
  accounts: AccountRec[];
  beneficiaries: BeneficiaryRec[];
  transactions: TxRec[];
  sessions: SessionRec[];
  notifications: NotificationRec[];
  verifications: VerificationRec[];
  incidents: IncidentRec[];
  actions: ActionRec[];
  events: EventRec[];
  decisions: DecisionRec[];
  rate_limits: RateLimitRec[];
  ai_available: boolean;
  fail_next: string[];
  seq: number;
}
