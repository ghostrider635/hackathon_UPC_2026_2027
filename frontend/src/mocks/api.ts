/**
 * Façade du backend simulé : mêmes routes et mêmes formats JSON que le contrat d'API.
 * Les réponses sont `unknown` côté features et validées par Zod comme les réponses HTTP.
 */
import { AppError } from '@/core/domain';
import { authEvents } from '@/core/infrastructure/auth-events';
import { tokenStore } from '@/core/infrastructure/token-store';
import {
  adminIntervene,
  authenticate,
  createTransaction,
  fromCents,
  housekeeping,
  logEvent,
  login,
  nowIso,
  respondVerification,
  setAiAvailability,
  SIM_PROTECTION_MS,
  usdCents,
} from './engine';
import { runScenario, type ScenarioId } from './scenarios';
import { BROWSER_IP } from './seed';
import { loadDb, nextId, resetDb, saveDb } from './store';
import type { MockDb, UserRec } from './types';
import {
  accountDto,
  actionDto,
  beneficiaryDto,
  decisionDto,
  incidentDto,
  sessionDto,
  txDto,
  userDto,
  verificationDto,
} from './views';

const latency = () => new Promise((r) => setTimeout(r, 180 + Math.random() * 320));

/** Exécute un handler sur la base simulée ; la base est sauvegardée même en cas d'erreur (journalisation). */
async function call<T>(handler: (db: MockDb) => T, opts: { auth?: boolean } = {}): Promise<T> {
  await latency();
  const db = loadDb();
  try {
    housekeeping(db);
    return structuredClone(handler(db));
  } catch (e) {
    if (
      opts.auth !== false &&
      e instanceof AppError &&
      ['UNAUTHORIZED', 'SESSION_REVOKED', 'SESSION_EXPIRED'].includes(e.kind)
    ) {
      tokenStore.clear();
      authEvents.emitFailure(e.kind as 'UNAUTHORIZED' | 'SESSION_REVOKED' | 'SESSION_EXPIRED');
    }
    throw e;
  } finally {
    saveDb(db);
  }
}

/** « +243 81 000 0001 » → « +243 81 *** **01 » : le numéro complet ne quitte jamais la banque. */
function maskPhone(phone: string): string | null {
  const d = phone.replace(/\D/g, '');
  if (d.length < 7) return null;
  return `+${d.slice(0, 3)} ${d.slice(3, 5)} *** **${d.slice(-2)}`;
}

const auth = (db: MockDb) => authenticate(db, tokenStore.get());
function admin(db: MockDb): UserRec {
  const { user, session } = auth(db);
  if (user.role !== 'ADMIN') {
    logEvent(db, 'UNAUTHORIZED_ACCESS', {
      userId: user.id,
      sessionId: session.id,
      ip: session.ip_address,
      details: 'Accès à l’espace administrateur refusé',
      severity: 'MEDIUM',
    });
    throw new AppError('FORBIDDEN', 'Accès réservé aux administrateurs.');
  }
  return user;
}

export interface ListParams {
  page?: number;
  page_size?: number;
  status?: string;
  type?: string;
  search?: string;
}

function pageOf<T>(items: T[], p: ListParams) {
  const page = Math.max(1, p.page ?? 1);
  const size = Math.min(100, Math.max(1, p.page_size ?? 10));
  return { items: items.slice((page - 1) * size, page * size), total: items.length, page, page_size: size };
}

export const mockApi = {
  auth: {
    login: (body: { username: string; password: string; device_id: string }) =>
      call(
        (db) => {
          const { session, user } = login(
            db,
            body.username,
            body.password,
            body.device_id,
            BROWSER_IP,
            navigator.userAgent.includes('Firefox') ? 'Firefox · Windows' : 'Chrome · Windows',
          );
          return {
            token: session.token,
            session_id: session.id,
            expires_at: session.expires_at,
            user: userDto(user),
          };
        },
        { auth: false },
      ),
    register: (body: { full_name: string; email: string; username: string; password: string }) =>
      call(
        (db) => {
          if (db.users.some((u) => u.username.toLowerCase() === body.username.toLowerCase()))
            throw new AppError('CONFLICT', 'Cet identifiant est déjà utilisé.');
          if (db.users.some((u) => u.email.toLowerCase() === body.email.toLowerCase()))
            throw new AppError('CONFLICT', 'Cette adresse e-mail est déjà utilisée.');
          const user: UserRec = {
            id: nextId(db, 'USR'),
            full_name: body.full_name,
            email: body.email,
            username: body.username,
            password: body.password,
            role: 'CLIENT',
            status: 'ACTIVE',
            country: 'RD Congo',
            city: 'Kinshasa',
            phone: '',
            created_at: nowIso(),
          };
          db.users.push(user);
          db.accounts.push({
            id: nextId(db, 'ACC'),
            user_id: user.id,
            account_number: `RS-CD-${String(2000 + db.seq).padStart(4, '0')}-${String(600000 + db.seq).padStart(6, '0')}-USD`,
            label: 'Compte courant USD',
            balance: '500.00',
            currency: 'USD',
            status: 'ACTIVE',
            risk_level: 'LOW',
            updated_at: nowIso(),
          });
          return userDto(user);
        },
        { auth: false },
      ),
    logout: () =>
      call(
        (db) => {
          const token = tokenStore.get();
          const s = db.sessions.find((x) => x.token === token);
          if (s && s.status === 'ACTIVE') Object.assign(s, { status: 'REVOKED', revoked_at: nowIso() });
          return { status: 'ok' };
        },
        { auth: false },
      ),
    me: () => call((db) => userDto(auth(db).user)),
  },

  client: {
    accounts: () => call((db) => db.accounts.filter((a) => a.user_id === auth(db).user.id).map(accountDto)),
    transactions: (p: ListParams) =>
      call((db) => {
        const { user } = auth(db);
        const mine = new Set(db.accounts.filter((a) => a.user_id === user.id).map((a) => a.id));
        const benAccounts = new Map(db.beneficiaries.map((b) => [b.id, b.beneficiary_account_id]));
        const search = p.search?.trim().toLowerCase();
        const items = db.transactions
          .filter(
            (t) =>
              mine.has(t.account_id) ||
              (t.status === 'EXECUTED' &&
                t.beneficiary_id !== null &&
                mine.has(benAccounts.get(t.beneficiary_id) ?? '')),
          )
          .map((t) => txDto(db, t, mine))
          .filter((t) => (!p.status || t.status === p.status) && (!p.type || t.transaction_type === p.type))
          .filter(
            (t) =>
              !search || `${t.counterparty} ${t.description ?? ''} ${t.id}`.toLowerCase().includes(search),
          )
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        return pageOf(items, p);
      }),
    transfer: (
      body: {
        account_id: string;
        beneficiary_id: string;
        amount: string;
        currency: 'USD' | 'CDF';
        description: string | null;
      },
      idempotencyKey: string,
    ) =>
      call((db) => {
        const { user, session } = auth(db);
        const tx = createTransaction(db, user, session, {
          ...body,
          merchant: null,
          type: 'TRANSFER',
          idempotency_key: idempotencyKey,
        });
        return txDto(db, tx, new Set([tx.account_id]));
      }),
    payment: (
      body: {
        account_id: string;
        merchant: string;
        reference: string | null;
        amount: string;
        currency: 'USD' | 'CDF';
      },
      idempotencyKey: string,
    ) =>
      call((db) => {
        const { user, session } = auth(db);
        const tx = createTransaction(db, user, session, {
          account_id: body.account_id,
          beneficiary_id: null,
          merchant: body.merchant,
          amount: body.amount,
          currency: body.currency,
          description: body.reference,
          type: 'PAYMENT',
          idempotency_key: idempotencyKey,
        });
        return txDto(db, tx, new Set([tx.account_id]));
      }),
    beneficiaries: () =>
      call((db) => {
        const { user } = auth(db);
        return db.beneficiaries.filter((b) => b.user_id === user.id).map((b) => beneficiaryDto(db, b));
      }),
    addBeneficiary: (body: { account_number: string; alias: string }) =>
      call((db) => {
        const { user, session } = auth(db);
        const acc = db.accounts.find(
          (a) => a.account_number.toUpperCase() === body.account_number.trim().toUpperCase(),
        );
        if (!acc) throw new AppError('NOT_FOUND', 'Aucun compte RawSecure ne correspond à ce numéro.');
        if (acc.user_id === user.id)
          throw new AppError('BUSINESS', 'Vous ne pouvez pas vous ajouter vous-même.');
        if (db.beneficiaries.some((b) => b.user_id === user.id && b.beneficiary_account_id === acc.id))
          throw new AppError('CONFLICT', 'Ce bénéficiaire existe déjà.');
        const ben = {
          id: nextId(db, 'BEN'),
          user_id: user.id,
          beneficiary_account_id: acc.id,
          alias: body.alias,
          status: 'ACTIVE' as const,
          created_at: nowIso(),
        };
        db.beneficiaries.unshift(ben);
        logEvent(db, 'BENEFICIARY_ADDED', {
          userId: user.id,
          sessionId: session.id,
          ip: session.ip_address,
          deviceId: session.device_id,
          details: `Bénéficiaire ajouté : ${body.alias}`,
        });
        return beneficiaryDto(db, ben);
      }),
    notifications: () =>
      call((db) => db.notifications.filter((n) => n.user_id === auth(db).user.id).slice(0, 50)),
    markRead: (id: string) =>
      call((db) => {
        const n = db.notifications.find((x) => x.id === id && x.user_id === auth(db).user.id);
        if (n) n.is_read = true;
        return { status: 'ok' };
      }),
    markAllRead: () =>
      call((db) => {
        const uid = auth(db).user.id;
        db.notifications.forEach((n) => {
          if (n.user_id === uid) n.is_read = true;
        });
        return { status: 'ok' };
      }),
    /** GET /api/client/security/sim-status : signal opérateur (simulé), numéro toujours masqué. */
    simStatus: () =>
      call((db) => {
        const { user } = auth(db);
        const changed = user.sim_changed_at ?? null;
        return {
          phone_masked: maskPhone(user.phone),
          sim_changed_at: changed,
          protection_until: changed
            ? new Date(new Date(changed).getTime() + SIM_PROTECTION_MS).toISOString()
            : null,
        };
      }),
    sessions: () =>
      call((db) => {
        const { user, session } = auth(db);
        return db.sessions
          .filter((s) => s.user_id === user.id)
          .slice(0, 20)
          .map((s) => sessionDto(s, session.id));
      }),
    revokeSession: (id: string) =>
      call((db) => {
        const { user } = auth(db);
        const s = db.sessions.find((x) => x.id === id && x.user_id === user.id);
        if (!s) throw new AppError('NOT_FOUND', 'Session introuvable.');
        if (s.status === 'ACTIVE') Object.assign(s, { status: 'REVOKED', revoked_at: nowIso() });
        return { status: 'ok' };
      }),
    verifications: () =>
      call((db) => {
        const { user } = auth(db);
        return db.verifications
          .filter((v) => v.user_id === user.id)
          .slice(0, 20)
          .map((v) => verificationDto(db, v));
      }),
    respondVerification: (id: string, body: { response: 'CONFIRMED' | 'DENIED'; password: string }) =>
      call((db) => {
        const { user, session } = auth(db);
        respondVerification(db, user, session, id, body.response, body.password);
        const v = db.verifications.find((x) => x.id === id);
        if (!v) throw new AppError('NOT_FOUND', 'Vérification introuvable.');
        return verificationDto(db, v);
      }),
  },

  system: {
    status: () =>
      call((db) => {
        auth(db);
        return {
          bank: 'ok',
          ai_engine: {
            available: db.ai_available,
            latency_ms: db.ai_available ? Math.round(40 + Math.random() * 60) : null,
            last_checked: nowIso(),
          },
        };
      }),
  },

  admin: {
    stats: () =>
      call((db) => {
        admin(db);
        const tx = db.transactions;
        const count = (s: string[]) => tx.filter((t) => s.includes(t.status)).length;
        const protectedUsd = tx
          .filter(
            (t) =>
              ['SUSPENDED', 'REJECTED', 'PENDING_VERIFICATION'].includes(t.status) &&
              t.risk_level &&
              t.risk_level !== 'LOW',
          )
          .reduce((s, t) => s + usdCents(t.amount, t.currency), 0);
        const cyberTypes = new Set([
          'BRUTE_FORCE',
          'SQL_INJECTION',
          'SESSION_HIJACK',
          'ACCOUNT_TAKEOVER_SUSPECTED',
          'PRIVILEGE_ESCALATION',
          'COMBINED_ATTACK',
        ]);
        return {
          clients: db.users.filter((u) => u.role === 'CLIENT').length,
          transactions_total: tx.length,
          transactions_authorized: count(['EXECUTED', 'APPROVED']),
          transactions_suspended: count(['SUSPENDED', 'PENDING_VERIFICATION']),
          transactions_rejected: count(['REJECTED']),
          transactions_pending_analysis: count(['PENDING_ANALYSIS']),
          fraud_confirmed: tx.filter((t) => t.fraud_confirmed).length,
          protected_funds_usd: fromCents(protectedUsd),
          attacks_detected: db.incidents.filter((i) => cyberTypes.has(i.incident_type)).length,
          sessions_revoked: db.sessions.filter((s) => s.status === 'REVOKED').length,
          accounts_restricted: db.accounts.filter((a) => a.status !== 'ACTIVE').length,
          incidents_open: db.incidents.filter((i) => !['RESOLVED', 'CONTAINED'].includes(i.status)).length,
          incidents_total: db.incidents.length,
          ai_decisions: db.decisions.length,
          actions_success: db.actions.filter((a) => a.status === 'SUCCESS').length,
          actions_failed: db.actions.filter((a) => a.status === 'FAILED').length,
          verifications_confirmed: db.verifications.filter((v) => v.status === 'CONFIRMED').length,
          verifications_denied: db.verifications.filter((v) => v.status === 'DENIED').length,
          verifications_pending: db.verifications.filter((v) => v.status === 'PENDING').length,
        };
      }),
    charts: (days: number) =>
      call((db) => {
        admin(db);
        const dates = Array.from({ length: days }, (_, i) =>
          new Date(Date.now() - (days - 1 - i) * 86400_000).toISOString().slice(0, 10),
        );
        const byDay = dates.map((date) => {
          const ofDay = db.transactions.filter((t) => t.created_at.startsWith(date));
          const c = (s: string[]) => ofDay.filter((t) => s.includes(t.status)).length;
          return {
            date,
            executed: c(['EXECUTED', 'APPROVED']),
            suspended: c(['SUSPENDED', 'PENDING_VERIFICATION']),
            rejected: c(['REJECTED']),
            pending: c(['PENDING_ANALYSIS']),
          };
        });
        let cumul = 0;
        const protectedFunds = dates.map((date) => {
          cumul += db.transactions
            .filter(
              (t) =>
                t.created_at.startsWith(date) &&
                ['SUSPENDED', 'REJECTED', 'PENDING_VERIFICATION'].includes(t.status),
            )
            .reduce((s, t) => s + usdCents(t.amount, t.currency), 0);
          return { date, amount_usd: fromCents(cumul) };
        });
        const risks = (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).map((r) => ({
          risk_level: r,
          count: db.transactions.filter((t) => t.risk_level === r).length,
        }));
        const attackCounts = new Map<string, number>();
        db.incidents.forEach((i) =>
          attackCounts.set(i.incident_type, (attackCounts.get(i.incident_type) ?? 0) + 1),
        );
        return {
          transactions_by_day: byDay,
          risk_distribution: risks,
          attacks_by_type: [...attackCounts].map(([type, count]) => ({ type, count })),
          protected_funds: protectedFunds,
        };
      }),
    aiHealth: () =>
      call((db) => {
        admin(db);
        return {
          available: db.ai_available,
          latency_ms: db.ai_available ? Math.round(40 + Math.random() * 60) : null,
          last_checked: nowIso(),
          last_error: db.ai_available ? null : 'ConnectError: connexion refusée (192.168.10.2:5001)',
          url: 'http://192.168.10.2:5001 (simulé)',
        };
      }),
    transactions: (p: ListParams) =>
      call((db) => {
        admin(db);
        const search = p.search?.trim().toLowerCase();
        const items = db.transactions
          .filter((t) => (!p.status || t.status === p.status) && (!p.type || t.transaction_type === p.type))
          .map((t) => txDto(db, t))
          .filter(
            (t) =>
              !search || `${t.counterparty} ${t.holder_name ?? ''} ${t.id}`.toLowerCase().includes(search),
          );
        return pageOf(items, p);
      }),
    intervene: (id: string, body: { decision: 'APPROVE' | 'REJECT' | 'RETRY_ANALYSIS'; reason: string }) =>
      call((db) => txDto(db, adminIntervene(db, admin(db), id, body.decision, body.reason))),
    incidents: (status?: string) =>
      call((db) => {
        admin(db);
        return db.incidents
          .filter((i) => !status || i.status === status)
          .slice(0, 100)
          .map((i) => incidentDto(db, i));
      }),
    incident: (id: string) =>
      call((db) => {
        admin(db);
        const inc = db.incidents.find((i) => i.id === id);
        if (!inc) throw new AppError('NOT_FOUND', 'Incident introuvable.');
        const tx = db.transactions.find((t) => t.id === inc.transaction_id);
        return {
          incident: incidentDto(db, inc),
          events: db.events.filter((e) => e.incident_id === id),
          decisions: db.decisions.filter((d) => d.incident_id === id).map((d) => decisionDto(db, d)),
          actions: db.actions.filter((a) => a.incident_id === id).map(actionDto),
          verifications: db.verifications
            .filter((v) => v.incident_id === id)
            .map((v) => verificationDto(db, v)),
          transaction: tx ? txDto(db, tx) : null,
        };
      }),
    resolveIncident: (id: string) =>
      call((db) => {
        const a = admin(db);
        const inc = db.incidents.find((i) => i.id === id);
        if (!inc) throw new AppError('NOT_FOUND', 'Incident introuvable.');
        Object.assign(inc, { status: 'RESOLVED', resolved_at: nowIso() });
        logEvent(db, 'ADMIN_ACTION', { userId: a.id, ip: BROWSER_IP, details: `Incident ${id} résolu` });
        return incidentDto(db, inc);
      }),
    actions: (limit: number) =>
      call((db) => {
        admin(db);
        return db.actions.slice(0, limit).map(actionDto);
      }),
    feed: (limit: number) =>
      call((db) => {
        admin(db);
        return db.decisions.slice(0, limit).map((d) => decisionDto(db, d));
      }),
  },

  demo: {
    run: (id: ScenarioId) =>
      call((db) => {
        auth(db);
        return runScenario(db, id);
      }),
    setAiAvailability: (available: boolean) =>
      call((db) => {
        auth(db);
        setAiAvailability(db, available);
        return { ai_available: db.ai_available };
      }),
    reset: async () => {
      await latency();
      resetDb();
      tokenStore.clear();
      authEvents.emitFailure('UNAUTHORIZED');
      return { status: 'ok' };
    },
  },
};

export type MockApi = typeof mockApi;
