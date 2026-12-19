/**
 * Moteur du backend simulé : reproduit les règles bancaires (contrôles, exécution atomique, idempotence)
 * et un moteur IA à règles (fraud_agent, cyber_agent, response_agent) pour développer sans serveur réel.
 */
import { AppError, randomUuid } from '@/core/domain';
import { BROWSER_IP } from './seed';
import { nextId } from './store';
import type {
  AccountRec,
  ActionRec,
  Cur,
  DecisionRec,
  EventRec,
  IncidentRec,
  MockDb,
  NotificationRec,
  Risk,
  SessionRec,
  TxRec,
  UserRec,
} from './types';

export const nowIso = (): string => new Date().toISOString();
/** Période de protection renforcée après un échange de carte SIM. */
export const SIM_PROTECTION_MS = 72 * 3600_000;

const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();
export const toCents = (s: string): number => Math.round(Number(s) * 100);
export const fromCents = (c: number): string => (c / 100).toFixed(2);
const CDF_PER_USD = 2850;
export const usdCents = (amount: string, cur: Cur): number =>
  cur === 'USD' ? toCents(amount) : Math.round(toCents(amount) / CDF_PER_USD);
const RISK_RANK: Record<Risk, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
const maxRisk = (a: Risk, b: Risk): Risk => (RISK_RANK[a] >= RISK_RANK[b] ? a : b);

const LOGIN_WINDOW_MS = 60_000;
const BRUTE_FORCE_THRESHOLD = 5;
const LOCAL_LOCKOUT = 10;
const RATE_LIMIT_MS = 15 * 60_000;
const VERIFICATION_TTL_MS = 10 * 60_000;
const SESSION_TTL_MS = 60 * 60_000;
const MAX_AUTO_ACTIONS = 6;

export function geolocate(ip: string): string {
  if (ip.startsWith('41.243.') || ip.startsWith('192.168.') || ip.startsWith('10.')) return 'RD Congo';
  if (ip.startsWith('45.155.')) return 'Russie';
  if (ip.startsWith('185.220.')) return 'Pays-Bas (Tor)';
  if (ip.startsWith('103.21.')) return 'Singapour';
  if (ip.startsWith('196.13.')) return 'Rwanda';
  return 'Étranger';
}

// --- Utilitaires d'accès ----------------------------------------------------------
export function userById(db: MockDb, id: string | null): UserRec | undefined {
  return id ? db.users.find((u) => u.id === id) : undefined;
}
export function accountById(db: MockDb, id: string | null): AccountRec | undefined {
  return id ? db.accounts.find((a) => a.id === id) : undefined;
}
function txById(db: MockDb, id: string | null): TxRec | undefined {
  return id ? db.transactions.find((t) => t.id === id) : undefined;
}
function incidentById(db: MockDb, id: string | null): IncidentRec | undefined {
  return id ? db.incidents.find((i) => i.id === id) : undefined;
}

export function notify(
  db: MockDb,
  userId: string,
  title: string,
  message: string,
  type: NotificationRec['type'],
): void {
  db.notifications.unshift({
    id: nextId(db, 'NOT'),
    user_id: userId,
    title,
    message,
    type,
    is_read: false,
    created_at: nowIso(),
  });
}
function notifyAdmins(
  db: MockDb,
  title: string,
  message: string,
  type: NotificationRec['type'] = 'ADMIN',
): number {
  const admins = db.users.filter((u) => u.role === 'ADMIN' && u.status === 'ACTIVE');
  admins.forEach((a) => notify(db, a.id, title, message, type));
  return admins.length;
}

function recordDecision(db: MockDb, d: Omit<DecisionRec, 'id' | 'created_at'>): void {
  db.decisions.unshift({ ...d, id: nextId(db, 'DEC'), created_at: nowIso() });
}

function upsertIncident(
  db: MockDb,
  id: string | null,
  data: Omit<IncidentRec, 'id' | 'created_at' | 'resolved_at' | 'status'>,
): IncidentRec {
  const existing = incidentById(db, id);
  if (existing) {
    existing.severity = maxRisk(existing.severity, data.severity);
    if (data.transaction_id && !existing.transaction_id) {
      existing.transaction_id = data.transaction_id;
      if (existing.incident_type !== data.incident_type) existing.incident_type = 'COMBINED_ATTACK';
    }
    existing.session_id ??= data.session_id;
    if (data.ai_reason && !(existing.ai_reason ?? '').includes(data.ai_reason)) {
      existing.ai_reason = existing.ai_reason ? `${existing.ai_reason} · ${data.ai_reason}` : data.ai_reason;
    }
    if (existing.status === 'RESOLVED') existing.status = 'OPEN';
    return existing;
  }
  const inc: IncidentRec = {
    ...data,
    id: id ?? nextId(db, 'INC'),
    status: 'OPEN',
    created_at: nowIso(),
    resolved_at: null,
  };
  db.incidents.unshift(inc);
  return inc;
}

function escalate(db: MockDb, inc: IncidentRec, why: string): void {
  if (inc.status === 'ESCALATED') return;
  inc.status = 'ESCALATED';
  notifyAdmins(
    db,
    `Incident ${inc.id} escaladé`,
    `${why}. Une intervention humaine est requise.`,
    'ESCALATION',
  );
  recordDecision(db, {
    agent: 'response_agent',
    incident_id: inc.id,
    subject_type: 'ACTION_RESULT',
    subject_id: inc.id,
    decision: 'ESCALATE',
    threat_type: inc.incident_type,
    risk_level: inc.severity,
    reason: why,
    recommended_actions: ['NOTIFY_ADMIN'],
  });
}

// --- Exécution des mesures de protection (équivalent de POST /api/actions/execute) ---------------
const CONTAINMENT = new Set([
  'REVOKE_SESSION',
  'REVOKE_ALL_SESSIONS',
  'SUSPEND_TRANSACTION',
  'REJECT_TRANSACTION',
  'RESTRICT_ACCOUNT',
  'RATE_LIMIT_SOURCE',
]);
const ALTERNATIVES: Record<string, { type: string; targetType: string } | undefined> = {
  REVOKE_SESSION: { type: 'REVOKE_ALL_SESSIONS', targetType: 'USER' },
  RATE_LIMIT_SOURCE: { type: 'REVOKE_ALL_SESSIONS', targetType: 'USER' },
  SUSPEND_TRANSACTION: { type: 'REJECT_TRANSACTION', targetType: 'TRANSACTION' },
  RESTRICT_ACCOUNT: { type: 'REVOKE_ALL_SESSIONS', targetType: 'USER' },
};
const STATE_MSG: Record<string, string> = {
  REVOKE_SESSION: 'Session révoquée et accès invalidé',
  REVOKE_ALL_SESSIONS: 'Toutes les sessions du client ont été révoquées',
  SUSPEND_TRANSACTION: 'Transaction suspendue, aucun débit effectué',
  REJECT_TRANSACTION: 'Transaction rejetée, aucun débit effectué',
  RESTRICT_ACCOUNT: 'Compte restreint : opérations sortantes bloquées',
  RATE_LIMIT_SOURCE: 'Source limitée pendant 15 minutes',
  REQUEST_VERIFICATION: 'Vérification demandée au client',
  NOTIFY_CLIENT: 'Client notifié',
  NOTIFY_ADMIN: 'Administrateurs notifiés',
  MONITOR_ACCOUNT: 'Compte placé sous surveillance renforcée',
};

class ActionFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface ActionRequest {
  incident_id: string;
  agent: string;
  action_type: string;
  target_type: string;
  target_id: string;
  reason: string;
  userId?: string | null;
}

function applyAction(db: MockDb, req: ActionRequest): string {
  const { action_type: t, target_id: id } = req;
  switch (t) {
    case 'REVOKE_SESSION': {
      const s = db.sessions.find((x) => x.id === id);
      if (!s) throw new ActionFailure('TARGET_NOT_FOUND', `Session introuvable : ${id}`);
      if (s.status === 'ACTIVE') Object.assign(s, { status: 'REVOKED', revoked_at: nowIso() });
      return s.status;
    }
    case 'REVOKE_ALL_SESSIONS':
      db.sessions
        .filter((s) => s.user_id === id && s.status === 'ACTIVE')
        .forEach((s) => Object.assign(s, { status: 'REVOKED', revoked_at: nowIso() }));
      return 'REVOKED';
    case 'SUSPEND_TRANSACTION':
    case 'REJECT_TRANSACTION': {
      const tx = txById(db, id);
      if (!tx) throw new ActionFailure('TARGET_NOT_FOUND', `Transaction introuvable : ${id}`);
      if (tx.status === 'EXECUTED') throw new ActionFailure('ALREADY_EXECUTED', 'Transaction déjà exécutée');
      if (t === 'REJECT_TRANSACTION') tx.status = 'REJECTED';
      else if (tx.status !== 'REJECTED' && tx.status !== 'PENDING_VERIFICATION') tx.status = 'SUSPENDED';
      tx.updated_at = nowIso();
      return tx.status;
    }
    case 'RESTRICT_ACCOUNT':
    case 'MONITOR_ACCOUNT': {
      const accs =
        req.target_type === 'USER'
          ? db.accounts.filter((a) => a.user_id === id)
          : db.accounts.filter((a) => a.id === id);
      if (accs.length === 0) throw new ActionFailure('TARGET_NOT_FOUND', `Compte introuvable : ${id}`);
      accs.forEach((a) => {
        if (t === 'RESTRICT_ACCOUNT' && a.status === 'ACTIVE') a.status = 'RESTRICTED';
        if (t === 'MONITOR_ACCOUNT') a.risk_level = maxRisk(a.risk_level, 'HIGH');
        a.updated_at = nowIso();
      });
      return t === 'RESTRICT_ACCOUNT' ? 'RESTRICTED' : 'MONITORED';
    }
    case 'RATE_LIMIT_SOURCE':
      db.rate_limits.push({
        ip_address: id,
        reason: req.reason,
        created_by: req.agent,
        expires_at: new Date(Date.now() + RATE_LIMIT_MS).toISOString(),
      });
      return 'RATE_LIMITED';
    case 'REQUEST_VERIFICATION': {
      const tx = txById(db, id);
      if (!tx) throw new ActionFailure('TARGET_NOT_FOUND', `Transaction introuvable : ${id}`);
      if (tx.status === 'EXECUTED' || tx.status === 'REJECTED')
        throw new ActionFailure('INVALID_STATE', `Transaction ${tx.status}`);
      const owner = accountById(db, tx.account_id)?.user_id;
      if (!owner) throw new ActionFailure('TARGET_NOT_FOUND', 'Titulaire introuvable');
      if (!db.verifications.some((v) => v.transaction_id === tx.id && v.status === 'PENDING')) {
        db.verifications.unshift({
          id: nextId(db, 'VER'),
          user_id: owner,
          transaction_id: tx.id,
          incident_id: req.incident_id,
          status: 'PENDING',
          expires_at: new Date(Date.now() + VERIFICATION_TTL_MS).toISOString(),
          responded_at: null,
          created_at: nowIso(),
        });
        notify(
          db,
          owner,
          'Vérification requise',
          `Confirmez ou contestez l’opération de ${tx.amount} ${tx.currency} vers ${tx.counterparty}.`,
          'VERIFICATION',
        );
      }
      tx.status = 'PENDING_VERIFICATION';
      tx.updated_at = nowIso();
      return 'PENDING_VERIFICATION';
    }
    case 'NOTIFY_CLIENT':
      if (!userById(db, id)) throw new ActionFailure('TARGET_NOT_FOUND', `Client introuvable : ${id}`);
      notify(db, id, 'Alerte de sécurité', req.reason, 'SECURITY');
      return 'NOTIFIED';
    case 'NOTIFY_ADMIN':
      notifyAdmins(db, `Incident ${req.incident_id}`, req.reason);
      return 'NOTIFIED';
    default:
      throw new ActionFailure('UNSUPPORTED_ACTION', `Action non autorisée : ${t}`);
  }
}

export function executeAction(db: MockDb, req: ActionRequest, depth = 0): ActionRec {
  const idem = `${req.incident_id}-${req.action_type}-${req.target_id}`;
  const existing = db.actions.find((a) => a.idempotency_key === idem);
  if (existing) return existing;
  const inc = incidentById(db, req.incident_id);
  const auto = !req.agent.startsWith('admin');
  const rec: ActionRec = {
    id: nextId(db, 'ACT'),
    incident_id: req.incident_id,
    agent_name: req.agent,
    action_type: req.action_type,
    target_type: req.target_type,
    target_id: req.target_id,
    reason: req.reason,
    status: 'PENDING',
    verified: false,
    message: '',
    error_code: null,
    target_state: null,
    idempotency_key: idem,
    created_at: nowIso(),
    verified_at: null,
  };
  if (inc && auto && db.actions.filter((a) => a.incident_id === inc.id).length >= MAX_AUTO_ACTIONS) {
    escalate(db, inc, `Limite de ${MAX_AUTO_ACTIONS} actions automatiques atteinte`);
    Object.assign(rec, {
      status: 'FAILED',
      error_code: 'AUTO_ACTION_LIMIT',
      message: 'Limite d’actions automatiques atteinte : incident transmis à un administrateur',
      verified_at: nowIso(),
    });
    db.actions.unshift(rec);
    return rec;
  }
  try {
    const failIdx = db.fail_next.indexOf(req.action_type);
    if (failIdx >= 0) {
      db.fail_next.splice(failIdx, 1);
      throw new ActionFailure(
        'SIMULATED_FAILURE',
        'Échec simulé (mode démonstration) : la mesure n’a pas abouti',
      );
    }
    rec.target_state = applyAction(db, req);
    Object.assign(rec, {
      status: 'SUCCESS',
      verified: true,
      message: STATE_MSG[req.action_type] ?? 'Mesure appliquée',
    });
  } catch (e) {
    const f =
      e instanceof ActionFailure
        ? e
        : new ActionFailure('ACTION_FAILED', 'La mesure de protection n’a pas abouti');
    Object.assign(rec, { status: 'FAILED', verified: false, error_code: f.code, message: f.message });
  }
  rec.verified_at = nowIso();
  db.actions.unshift(rec);

  if (inc && inc.status !== 'RESOLVED' && inc.status !== 'ESCALATED') {
    inc.status =
      rec.status === 'FAILED'
        ? 'INVESTIGATING'
        : CONTAINMENT.has(rec.action_type)
          ? 'CONTAINED'
          : inc.status === 'OPEN'
            ? 'INVESTIGATING'
            : inc.status;
  }

  // Défense adaptative : le response_agent reçoit le résultat (action-result) et choisit une alternative.
  if (rec.status === 'FAILED' && auto && inc) {
    const alt = ALTERNATIVES[req.action_type];
    const altTarget =
      alt?.targetType === 'USER'
        ? (req.userId ?? inc.user_id)
        : alt?.targetType === 'TRANSACTION'
          ? req.target_id
          : null;
    if (alt && altTarget && depth < 2) {
      recordDecision(db, {
        agent: 'response_agent',
        incident_id: inc.id,
        subject_type: 'ACTION_RESULT',
        subject_id: rec.id,
        decision: 'ADAPT',
        threat_type: inc.incident_type,
        risk_level: inc.severity,
        reason: `Échec de ${req.action_type} : stratégie alternative ${alt.type}`,
        recommended_actions: [alt.type],
      });
      executeAction(
        db,
        {
          ...req,
          agent: 'response_agent',
          action_type: alt.type,
          target_type: alt.targetType,
          target_id: altTarget,
          reason: `Alternative après l’échec de ${req.action_type}`,
        },
        depth + 1,
      );
    } else {
      escalate(
        db,
        inc,
        `La mesure ${req.action_type} a échoué et aucune alternative autorisée n’est disponible`,
      );
    }
  }
  return rec;
}

function runActions(
  db: MockDb,
  inc: IncidentRec,
  agent: string,
  actions: string[],
  reason: string,
  t: {
    userId: string | null;
    sessionId: string | null;
    txId: string | null;
    ip: string | null;
    accountId: string | null;
  },
): void {
  const targets: Record<string, [string, string | null]> = {
    REVOKE_SESSION: ['SESSION', t.sessionId],
    REVOKE_ALL_SESSIONS: ['USER', t.userId],
    SUSPEND_TRANSACTION: ['TRANSACTION', t.txId],
    REJECT_TRANSACTION: ['TRANSACTION', t.txId],
    REQUEST_VERIFICATION: ['TRANSACTION', t.txId],
    RESTRICT_ACCOUNT: t.accountId ? ['ACCOUNT', t.accountId] : ['USER', t.userId],
    MONITOR_ACCOUNT: t.accountId ? ['ACCOUNT', t.accountId] : ['USER', t.userId],
    RATE_LIMIT_SOURCE: ['IP', t.ip],
    NOTIFY_CLIENT: ['USER', t.userId],
    NOTIFY_ADMIN: ['INCIDENT', inc.id],
  };
  for (const a of actions) {
    const target = targets[a];
    if (!target || !target[1]) continue;
    executeAction(db, {
      incident_id: inc.id,
      agent,
      action_type: a,
      target_type: target[0],
      target_id: target[1],
      reason,
      userId: t.userId,
    });
  }
}

// --- Événements de sécurité + Cyber Security Agent ---------------------------------
interface EventInput {
  userId?: string | null;
  sessionId?: string | null;
  ip: string;
  deviceId?: string | null;
  details: string;
  severity?: Risk;
}

export function logEvent(db: MockDb, type: string, input: EventInput): EventRec {
  const ev: EventRec = {
    id: nextId(db, 'EVT'),
    user_id: input.userId ?? null,
    session_id: input.sessionId ?? null,
    incident_id: null,
    event_type: type,
    ip_address: input.ip,
    device_id: input.deviceId ?? null,
    country: geolocate(input.ip),
    details: input.details,
    severity: input.severity ?? 'LOW',
    created_at: nowIso(),
  };
  db.events.unshift(ev);
  if (db.ai_available) cyberAgent(db, ev);
  return ev;
}

function loginFailures(db: MockDb, ip: string): number {
  const since = ago(LOGIN_WINDOW_MS);
  return db.events.filter(
    (e) => e.event_type === 'LOGIN_FAILED' && e.ip_address === ip && e.created_at >= since,
  ).length;
}

function cyberAgent(db: MockDb, ev: EventRec): void {
  let verdict: { threat: string; risk: Risk; reason: string; actions: string[] } | null = null;
  const foreign = ev.country !== 'RD Congo';
  switch (ev.event_type) {
    case 'LOGIN_FAILED':
    case 'BRUTE_FORCE_SUSPECTED': {
      const n = loginFailures(db, ev.ip_address);
      if (n >= BRUTE_FORCE_THRESHOLD) {
        verdict = {
          threat: 'BRUTE_FORCE',
          risk: 'CRITICAL',
          reason: `${n} tentatives de connexion échouées en 60 s depuis ${ev.ip_address}`,
          actions: ['RATE_LIMIT_SOURCE', 'NOTIFY_CLIENT', 'NOTIFY_ADMIN'],
        };
      }
      break;
    }
    case 'SQL_INJECTION_SUSPECTED':
      verdict = {
        threat: 'SQL_INJECTION',
        risk: 'HIGH',
        reason: 'Charge malveillante (injection SQL) bloquée par la validation des entrées',
        actions: ['RATE_LIMIT_SOURCE', 'NOTIFY_ADMIN'],
      };
      break;
    case 'NEW_DEVICE':
      if (foreign)
        verdict = {
          threat: 'ACCOUNT_TAKEOVER_SUSPECTED',
          risk: 'HIGH',
          reason: `Connexion depuis un nouvel appareil situé en ${ev.country}`,
          actions: ['MONITOR_ACCOUNT', 'NOTIFY_CLIENT'],
        };
      break;
    case 'SIM_SWAP':
      verdict = {
        threat: 'SIM_SWAP',
        risk: 'HIGH',
        reason:
          'Carte SIM du client remplacée chez l’opérateur : risque de détournement des SMS et codes de confirmation',
        actions: ['MONITOR_ACCOUNT', 'NOTIFY_CLIENT', 'NOTIFY_ADMIN'],
      };
      break;
    case 'SESSION_ANOMALY':
      verdict = {
        threat: 'SESSION_HIJACK',
        risk: 'HIGH',
        reason: 'Jeton de session réutilisé depuis une autre adresse IP et un autre appareil',
        actions: ['REVOKE_SESSION', 'NOTIFY_CLIENT'],
      };
      break;
    case 'UNAUTHORIZED_ACCESS':
      verdict = {
        threat: 'PRIVILEGE_ESCALATION',
        risk: 'MEDIUM',
        reason: 'Tentative d’accès à une ressource non autorisée',
        actions: ['NOTIFY_ADMIN'],
      };
      break;
    default:
      return;
  }
  if (!verdict) return;
  // Mémoire des incidents : on regroupe les événements d'une même attaque (même type, même client, même IP).
  const memory = db.incidents.find(
    (i) =>
      i.incident_type === verdict.threat &&
      i.status !== 'RESOLVED' &&
      i.user_id === ev.user_id &&
      db.events.some((e) => e.incident_id === i.id && e.ip_address === ev.ip_address),
  );
  const inc = upsertIncident(db, memory?.id ?? null, {
    user_id: ev.user_id,
    session_id: ev.session_id,
    transaction_id: null,
    incident_type: verdict.threat,
    severity: verdict.risk,
    ai_reason: verdict.reason,
  });
  ev.incident_id = inc.id;
  ev.severity = maxRisk(ev.severity, verdict.risk);
  if (memory) return; // incident déjà en cours de traitement
  recordDecision(db, {
    agent: 'cyber_agent',
    incident_id: inc.id,
    subject_type: 'SECURITY_EVENT',
    subject_id: ev.id,
    decision: 'CONTAIN',
    threat_type: verdict.threat,
    risk_level: verdict.risk,
    reason: verdict.reason,
    recommended_actions: verdict.actions,
  });
  runActions(db, inc, 'response_agent', verdict.actions, verdict.reason, {
    userId: ev.user_id,
    sessionId: ev.session_id,
    txId: null,
    ip: ev.ip_address,
    accountId: null,
  });
}

// --- Sessions ----------------------------------------------------------------------
export function housekeeping(db: MockDb): void {
  const now = nowIso();
  db.sessions.forEach((s) => {
    if (s.status === 'ACTIVE' && s.expires_at < now) s.status = 'EXPIRED';
  });
  db.verifications.forEach((v) => {
    if (v.status === 'PENDING' && v.expires_at < now) {
      v.status = 'EXPIRED';
      v.responded_at = now;
      const tx = txById(db, v.transaction_id);
      if (tx && tx.status !== 'EXECUTED') {
        tx.status = 'REJECTED';
        tx.ai_reason = `${tx.ai_reason ?? ''} · Vérification expirée sans réponse du client`;
      }
      notify(
        db,
        v.user_id,
        'Vérification expirée',
        'Sans réponse de votre part, l’opération a été annulée. Aucun débit n’a été effectué.',
        'VERIFICATION',
      );
    }
  });
  db.rate_limits = db.rate_limits.filter((r) => r.expires_at > now);
}

export function authenticate(db: MockDb, token: string | null): { user: UserRec; session: SessionRec } {
  if (!token) throw new AppError('UNAUTHORIZED', 'Veuillez vous connecter.');
  const session = db.sessions.find((s) => s.token === token);
  if (!session) throw new AppError('UNAUTHORIZED', 'Session inconnue.');
  if (session.status === 'REVOKED')
    throw new AppError('SESSION_REVOKED', 'Votre session a été révoquée par mesure de sécurité.', {
      code: 'SESSION_REVOKED',
    });
  if (session.status === 'EXPIRED' || session.expires_at < nowIso()) {
    session.status = 'EXPIRED';
    throw new AppError('SESSION_EXPIRED', 'Votre session a expiré.', { code: 'SESSION_EXPIRED' });
  }
  const user = userById(db, session.user_id);
  if (!user || user.status !== 'ACTIVE') throw new AppError('FORBIDDEN', 'Compte utilisateur désactivé.');
  return { user, session };
}

export function rateLimitFor(db: MockDb, ip: string): { expires_at: string } | undefined {
  const now = nowIso();
  return db.rate_limits.find((r) => r.ip_address === ip && r.expires_at > now);
}

const USERNAME_RE = /^[A-Za-z0-9._@-]{3,80}$/;
const SQLI_RE = /('|")\s*(or|and)\s|union\s+select|;\s*(drop|delete|insert|update)\b|--|\/\*|\bsleep\s*\(/i;

export function login(
  db: MockDb,
  username: string,
  password: string,
  deviceId: string,
  ip: string = BROWSER_IP,
  userAgent = 'Chrome · Windows',
) {
  const limited = rateLimitFor(db, ip);
  if (limited) {
    const retry = Math.ceil((new Date(limited.expires_at).getTime() - Date.now()) / 1000);
    throw new AppError(
      'RATE_LIMITED',
      'Trop de tentatives depuis votre réseau : accès temporairement limité.',
      { retryAfterSeconds: retry },
    );
  }
  if (!USERNAME_RE.test(username)) {
    if (SQLI_RE.test(username)) {
      logEvent(db, 'SQL_INJECTION_SUSPECTED', {
        ip,
        deviceId,
        details: 'Champ « username » : motif TAUTOLOGY (charge non transmise)',
        severity: 'HIGH',
      });
    }
    throw new AppError('VALIDATION', 'Identifiant invalide.');
  }
  const user = db.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
  if (!user || user.password !== password) {
    logEvent(db, 'LOGIN_FAILED', {
      userId: user?.id ?? null,
      ip,
      deviceId,
      details: `Échec de connexion (${userAgent})`,
    });
    const n = loginFailures(db, ip);
    if (n === BRUTE_FORCE_THRESHOLD)
      logEvent(db, 'BRUTE_FORCE_SUSPECTED', {
        userId: user?.id ?? null,
        ip,
        deviceId,
        details: `${n} échecs en 60 s`,
        severity: 'HIGH',
      });
    if (n >= LOCAL_LOCKOUT && !rateLimitFor(db, ip)) {
      db.rate_limits.push({
        ip_address: ip,
        reason: `${n} échecs de connexion`,
        created_by: 'bank_firewall',
        expires_at: new Date(Date.now() + RATE_LIMIT_MS).toISOString(),
      });
    }
    throw new AppError('UNAUTHORIZED', 'Identifiant ou mot de passe incorrect.', {
      code: 'INVALID_CREDENTIALS',
    });
  }
  if (user.status !== 'ACTIVE') throw new AppError('FORBIDDEN', 'Compte utilisateur désactivé.');
  const isNewDevice = !db.sessions.some((s) => s.user_id === user.id && s.device_id === deviceId);
  const session: SessionRec = {
    id: nextId(db, 'SES'),
    user_id: user.id,
    token: `mock-${randomUuid()}`,
    ip_address: ip,
    device_id: deviceId,
    device_label: userAgent,
    country: geolocate(ip),
    status: 'ACTIVE',
    created_at: nowIso(),
    expires_at: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    revoked_at: null,
  };
  db.sessions.unshift(session);
  logEvent(db, 'LOGIN_SUCCESS', {
    userId: user.id,
    sessionId: session.id,
    ip,
    deviceId,
    details: `Connexion réussie (${userAgent})`,
  });
  if (isNewDevice)
    logEvent(db, 'NEW_DEVICE', {
      userId: user.id,
      sessionId: session.id,
      ip,
      deviceId,
      details: `Nouvel appareil : ${userAgent}`,
      severity: session.country === 'RD Congo' ? 'LOW' : 'MEDIUM',
    });
  return { session, user };
}

// --- Transactions + Fraud Detection Agent --------------------------------------------
export interface TxInput {
  account_id: string;
  beneficiary_id: string | null;
  merchant: string | null;
  amount: string;
  currency: Cur;
  description: string | null;
  type: 'TRANSFER' | 'PAYMENT';
  idempotency_key: string;
}

function usualAmountCents(db: MockDb, accountId: string): number {
  const done = db.transactions
    .filter((t) => t.account_id === accountId && t.status === 'EXECUTED')
    .slice(0, 20);
  if (done.length === 0) return 0;
  return Math.round(done.reduce((s, t) => s + toCents(t.amount), 0) / done.length);
}

function fraudAgent(db: MockDb, tx: TxRec, session: SessionRec | undefined) {
  const acc = accountById(db, tx.account_id);
  const userId = acc?.user_id ?? null;
  const amount = toCents(tx.amount);
  const usual = usualAmountCents(db, tx.account_id);
  const ben = db.beneficiaries.find((b) => b.id === tx.beneficiary_id);
  const newBeneficiary = ben ? Date.now() - new Date(ben.created_at).getTime() < 24 * 3600_000 : false;
  const newDevice = session
    ? !db.sessions.some(
        (s) => s.user_id === userId && s.device_id === session.device_id && s.id !== session.id,
      )
    : false;
  const lastHour = db.transactions.filter(
    (t) => t.account_id === tx.account_id && t.created_at >= ago(3600_000) && t.id !== tx.id,
  ).length;
  const cyber = db.incidents.find(
    (i) =>
      i.user_id === userId &&
      i.status !== 'RESOLVED' &&
      i.created_at >= ago(30 * 60_000) &&
      i.transaction_id === null,
  );

  const owner = userById(db, userId);
  const simChangedAt = owner?.sim_changed_at ? new Date(owner.sim_changed_at).getTime() : 0;
  const recentSim = simChangedAt > 0 && Date.now() - simChangedAt < SIM_PROTECTION_MS;

  let score = 0;
  const reasons: string[] = [];
  if (usual > 0 && amount > usual * 10) {
    score += 40;
    reasons.push(`montant ${Math.round(amount / usual)}× supérieur à l’habitude`);
  } else if (usual > 0 && amount > usual * 3) {
    score += 20;
    reasons.push('montant inhabituel');
  }
  if (newBeneficiary) {
    score += 25;
    reasons.push('nouveau bénéficiaire');
  }
  if (newDevice) {
    score += 20;
    reasons.push('nouvel appareil');
  }
  if (lastHour >= 3) {
    score += 15;
    reasons.push(`${lastHour} opérations dans l’heure`);
  }
  if (acc && amount > toCents(acc.balance) * 0.5) {
    score += 10;
    reasons.push('plus de 50 % du solde');
  }
  if (recentSim) {
    score += 35;
    reasons.push('carte SIM changée récemment');
  }
  if (cyber) {
    score += 50;
    reasons.push(`corrélée à l’alerte cyber ${cyber.id}`);
  }

  if (score >= 80)
    return {
      decision: 'REJECT' as const,
      risk: 'CRITICAL' as Risk,
      reason: cap(reasons),
      actions: cyber
        ? ['REJECT_TRANSACTION', 'REVOKE_SESSION', 'RESTRICT_ACCOUNT', 'NOTIFY_CLIENT', 'NOTIFY_ADMIN']
        : ['REJECT_TRANSACTION', 'NOTIFY_CLIENT', 'MONITOR_ACCOUNT'],
      incidentId: cyber?.id ?? null,
    };
  if (score >= 50)
    return {
      decision: 'SUSPEND' as const,
      risk: 'HIGH' as Risk,
      reason: cap(reasons),
      actions: ['SUSPEND_TRANSACTION', 'REQUEST_VERIFICATION'],
      incidentId: null,
    };
  if (score >= 30)
    return {
      decision: 'VERIFY' as const,
      risk: 'MEDIUM' as Risk,
      reason: cap(reasons),
      actions: ['REQUEST_VERIFICATION'],
      incidentId: null,
    };
  return {
    decision: 'ALLOW' as const,
    risk: 'LOW' as Risk,
    reason: reasons.length ? cap(reasons) : 'Comportement conforme à l’historique du client',
    actions: [] as string[],
    incidentId: null,
  };
}

function cap(reasons: string[]): string {
  const s = reasons.join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Exécution atomique : contrôles bancaires obligatoires puis débit / crédit. Jamais contournés par l'IA. */
function executeTx(db: MockDb, tx: TxRec): void {
  const acc = accountById(db, tx.account_id);
  const owner = acc ? userById(db, acc.user_id) : undefined;
  const fail = (why: string) => {
    tx.status = 'REJECTED';
    tx.ai_reason = `${tx.ai_reason ?? ''} · Contrôle bancaire : ${why}`;
    tx.updated_at = nowIso();
    if (owner)
      notify(
        db,
        owner.id,
        'Opération refusée',
        `Contrôle bancaire : ${why}. Aucun débit effectué.`,
        'TRANSACTION',
      );
  };
  if (!acc || !owner) return fail('compte introuvable');
  if (acc.status !== 'ACTIVE') return fail(`compte ${acc.status === 'RESTRICTED' ? 'restreint' : 'bloqué'}`);
  if (toCents(acc.balance) < toCents(tx.amount)) return fail('solde insuffisant');
  const ben = db.beneficiaries.find((b) => b.id === tx.beneficiary_id);
  const dest = ben ? accountById(db, ben.beneficiary_account_id) : undefined;
  if (tx.transaction_type === 'TRANSFER' && (!dest || dest.currency !== acc.currency))
    return fail('compte bénéficiaire invalide');
  acc.balance = fromCents(toCents(acc.balance) - toCents(tx.amount));
  acc.updated_at = nowIso();
  if (dest) {
    dest.balance = fromCents(toCents(dest.balance) + toCents(tx.amount));
    dest.updated_at = nowIso();
  }
  tx.status = 'EXECUTED';
  tx.updated_at = nowIso();
  notify(
    db,
    owner.id,
    'Opération exécutée',
    `${tx.transaction_type === 'TRANSFER' ? 'Virement' : 'Paiement'} de ${tx.amount} ${tx.currency} vers ${tx.counterparty}.`,
    'TRANSACTION',
  );
}

export function analyzeAndApply(db: MockDb, tx: TxRec): void {
  const acc = accountById(db, tx.account_id);
  const userId = acc?.user_id ?? null;
  if (!db.ai_available) {
    tx.status = 'PENDING_ANALYSIS';
    tx.ai_reason = 'Moteur IA indisponible : analyse reportée';
    logEvent(db, 'AI_ENGINE_UNAVAILABLE', {
      userId,
      ip: BROWSER_IP,
      details: `Analyse de ${tx.id} reportée`,
      severity: 'MEDIUM',
    });
    if (userId)
      notify(
        db,
        userId,
        'Analyse en cours',
        'Analyse en cours, votre compte n’a pas été débité. Nous vous informerons dès la décision.',
        'TRANSACTION',
      );
    return;
  }
  const session = db.sessions.find((s) => s.id === tx.session_id);
  const verdict = fraudAgent(db, tx, session);
  Object.assign(tx, {
    risk_level: verdict.risk,
    ai_decision: verdict.decision,
    ai_reason: verdict.reason,
    updated_at: nowIso(),
  });
  let inc: IncidentRec | null = null;
  if (verdict.decision !== 'ALLOW') {
    inc = upsertIncident(db, verdict.incidentId, {
      user_id: userId,
      session_id: tx.session_id,
      transaction_id: tx.id,
      incident_type: 'FRAUD_SUSPECTED',
      severity: verdict.risk,
      ai_reason: verdict.reason,
    });
    tx.incident_id = inc.id;
  }
  recordDecision(db, {
    agent: 'fraud_agent',
    incident_id: inc?.id ?? null,
    subject_type: 'TRANSACTION',
    subject_id: tx.id,
    decision: verdict.decision,
    threat_type: inc ? 'FRAUD' : null,
    risk_level: verdict.risk,
    reason: verdict.reason,
    recommended_actions: verdict.actions,
  });

  if (verdict.decision === 'ALLOW') {
    tx.status = 'APPROVED';
    executeTx(db, tx);
    return;
  }
  tx.status = verdict.decision === 'REJECT' ? 'REJECTED' : 'SUSPENDED';
  if (inc) {
    const actions =
      verdict.decision === 'VERIFY' ? ['SUSPEND_TRANSACTION', ...verdict.actions] : verdict.actions;
    runActions(
      db,
      inc,
      verdict.decision === 'REJECT' && verdict.incidentId ? 'response_agent' : 'fraud_agent',
      actions,
      verdict.reason,
      {
        userId,
        sessionId: tx.session_id,
        txId: tx.id,
        ip: session?.ip_address ?? null,
        accountId: tx.account_id,
      },
    );
  }
  if (userId && tx.status === 'REJECTED')
    notify(
      db,
      userId,
      'Opération bloquée',
      `Votre opération de ${tx.amount} ${tx.currency} a été bloquée : ${verdict.reason}. Aucun débit effectué.`,
      'SECURITY',
    );
}

export function createTransaction(db: MockDb, user: UserRec, session: SessionRec, input: TxInput): TxRec {
  const dup = db.transactions.find((t) => t.idempotency_key === input.idempotency_key);
  if (dup) return dup;
  const acc = accountById(db, input.account_id);
  if (!acc || acc.user_id !== user.id) {
    logEvent(db, 'UNAUTHORIZED_ACCESS', {
      userId: user.id,
      sessionId: session.id,
      ip: session.ip_address,
      details: 'Débit demandé sur un compte tiers',
      severity: 'MEDIUM',
    });
    throw new AppError('FORBIDDEN', 'Ce compte ne vous appartient pas.');
  }
  if (acc.status !== 'ACTIVE')
    throw new AppError(
      'BUSINESS',
      `Compte ${acc.status === 'RESTRICTED' ? 'restreint' : 'bloqué'} : les opérations sortantes sont suspendues.`,
      { code: 'ACCOUNT_RESTRICTED' },
    );
  if (input.currency !== acc.currency)
    throw new AppError('BUSINESS', 'La devise ne correspond pas au compte débité.');
  const amount = toCents(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError('VALIDATION', 'Montant invalide.');
  if (toCents(acc.balance) < amount)
    throw new AppError('BUSINESS', 'Solde insuffisant.', { code: 'INSUFFICIENT_FUNDS' });
  let counterparty = input.merchant ?? 'Commerçant';
  if (input.type === 'TRANSFER') {
    const ben = db.beneficiaries.find((b) => b.id === input.beneficiary_id && b.user_id === user.id);
    if (!ben || ben.status !== 'ACTIVE') throw new AppError('BUSINESS', 'Bénéficiaire invalide ou inactif.');
    const dest = accountById(db, ben.beneficiary_account_id);
    if (!dest || dest.currency !== acc.currency)
      throw new AppError('BUSINESS', 'Le compte bénéficiaire doit être dans la même devise.');
    counterparty = `${ben.alias} · ${dest.account_number}`;
  }
  const tx: TxRec = {
    id: nextId(db, 'TX'),
    account_id: acc.id,
    beneficiary_id: input.type === 'TRANSFER' ? input.beneficiary_id : null,
    session_id: session.id,
    counterparty,
    description: input.description,
    amount: fromCents(amount),
    currency: acc.currency,
    transaction_type: input.type,
    channel: 'WEB',
    status: 'PENDING_ANALYSIS',
    risk_level: null,
    ai_decision: null,
    ai_reason: null,
    idempotency_key: input.idempotency_key,
    incident_id: null,
    fraud_confirmed: false,
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  db.transactions.unshift(tx);
  analyzeAndApply(db, tx);
  return tx;
}

export function respondVerification(
  db: MockDb,
  user: UserRec,
  current: SessionRec,
  verificationId: string,
  response: 'CONFIRMED' | 'DENIED',
  password: string,
): void {
  const ver = db.verifications.find((v) => v.id === verificationId && v.user_id === user.id);
  if (!ver) throw new AppError('NOT_FOUND', 'Demande de vérification introuvable.');
  if (ver.status !== 'PENDING')
    throw new AppError(
      'CONFLICT',
      `Cette demande est déjà ${ver.status === 'EXPIRED' ? 'expirée' : 'traitée'}.`,
    );
  if (user.password !== password) {
    logEvent(db, 'STEP_UP_FAILED', {
      userId: user.id,
      sessionId: current.id,
      ip: current.ip_address,
      details: 'Échec de la vérification renforcée',
      severity: 'MEDIUM',
    });
    throw new AppError('VALIDATION', 'Vérification d’identité échouée : mot de passe incorrect.', {
      code: 'STEP_UP_FAILED',
    });
  }
  ver.status = response;
  ver.responded_at = nowIso();
  const tx = txById(db, ver.transaction_id);
  if (!tx) return;
  const inc = incidentById(db, ver.incident_id);
  const acc = accountById(db, tx.account_id);
  if (response === 'CONFIRMED') {
    const compromised =
      acc?.status !== 'ACTIVE' ||
      inc?.status === 'ESCALATED' ||
      inc?.severity === 'CRITICAL' ||
      db.sessions.find((s) => s.id === tx.session_id)?.status === 'REVOKED';
    recordDecision(db, {
      agent: 'fraud_agent',
      incident_id: inc?.id ?? null,
      subject_type: 'CLIENT_RESPONSE',
      subject_id: ver.id,
      decision: compromised ? 'SUSPEND' : 'ALLOW',
      threat_type: null,
      risk_level: compromised ? 'HIGH' : 'LOW',
      reason: compromised
        ? 'Client confirmé mais compte toujours compromis : maintien de la suspension'
        : 'Identité vérifiée et opération confirmée par le client',
      recommended_actions: compromised ? ['NOTIFY_ADMIN'] : [],
    });
    if (compromised) {
      tx.status = 'SUSPENDED';
      notify(
        db,
        user.id,
        'Confirmation enregistrée',
        'L’opération reste suspendue : votre compte fait l’objet d’une revue de sécurité par un conseiller.',
        'VERIFICATION',
      );
    } else {
      executeTx(db, tx);
      if (inc && inc.status !== 'ESCALATED')
        Object.assign(inc, { status: 'RESOLVED', resolved_at: nowIso() });
    }
    return;
  }
  // Contestation : fraude confirmée, l'IA adapte la stratégie de protection.
  tx.status = 'REJECTED';
  tx.fraud_confirmed = true;
  tx.updated_at = nowIso();
  const incident = upsertIncident(db, inc?.id ?? null, {
    user_id: user.id,
    session_id: tx.session_id,
    transaction_id: tx.id,
    incident_type: 'FRAUD_CONFIRMED',
    severity: 'HIGH',
    ai_reason: 'Opération contestée par le client (identité vérifiée)',
  });
  const actions = [
    'REJECT_TRANSACTION',
    ...(tx.session_id && tx.session_id !== current.id ? ['REVOKE_SESSION'] : []),
    'MONITOR_ACCOUNT',
    'NOTIFY_ADMIN',
  ];
  recordDecision(db, {
    agent: 'response_agent',
    incident_id: incident.id,
    subject_type: 'CLIENT_RESPONSE',
    subject_id: ver.id,
    decision: 'CONTAIN',
    threat_type: 'FRAUD_CONFIRMED',
    risk_level: 'HIGH',
    reason: 'Contestation du client : session d’origine révoquée et compte sous surveillance',
    recommended_actions: actions,
  });
  runActions(db, incident, 'response_agent', actions, 'Opération contestée par le client', {
    userId: user.id,
    sessionId: tx.session_id,
    txId: tx.id,
    ip: null,
    accountId: tx.account_id,
  });
  notify(
    db,
    user.id,
    'Contestation enregistrée',
    'L’opération a été annulée, aucun débit n’a été effectué. Nos équipes sécurisent votre compte.',
    'SECURITY',
  );
}

export function adminIntervene(
  db: MockDb,
  admin: UserRec,
  txId: string,
  decision: 'APPROVE' | 'REJECT' | 'RETRY_ANALYSIS',
  reason: string,
): TxRec {
  const tx = txById(db, txId);
  if (!tx) throw new AppError('NOT_FOUND', 'Transaction introuvable.');
  if (!['PENDING_ANALYSIS', 'SUSPENDED', 'PENDING_VERIFICATION'].includes(tx.status))
    throw new AppError('CONFLICT', `Intervention impossible : transaction ${tx.status}.`);
  logEvent(db, 'ADMIN_ACTION', {
    userId: admin.id,
    ip: BROWSER_IP,
    details: `${decision} sur ${tx.id} : ${reason}`,
  });
  if (decision === 'RETRY_ANALYSIS') {
    if (!db.ai_available) throw new AppError('SERVER', 'Le moteur IA est toujours indisponible.');
    analyzeAndApply(db, tx);
  } else if (decision === 'APPROVE') {
    tx.ai_reason = `${tx.ai_reason ?? ''} · Validation administrative (${admin.full_name}) : ${reason}`;
    executeTx(db, tx);
  } else {
    tx.status = 'REJECTED';
    tx.ai_reason = `${tx.ai_reason ?? ''} · Rejet administratif : ${reason}`;
    const owner = accountById(db, tx.account_id)?.user_id;
    if (owner)
      notify(
        db,
        owner,
        'Opération rejetée',
        'Après revue, votre opération a été rejetée. Aucun débit effectué.',
        'TRANSACTION',
      );
  }
  tx.updated_at = nowIso();
  return tx;
}

export function setAiAvailability(db: MockDb, available: boolean): void {
  db.ai_available = available;
  if (available) {
    // Relance automatique des analyses en attente.
    db.transactions.filter((t) => t.status === 'PENDING_ANALYSIS').forEach((t) => analyzeAndApply(db, t));
  }
}
