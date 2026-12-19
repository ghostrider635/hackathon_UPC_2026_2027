import { beforeEach, describe, expect, it } from 'vitest';
import { createTransaction, login } from './engine';
import { runScenario } from './scenarios';
import { createSeed, DEMO_CLIENT_ID } from './seed';
import type { MockDb } from './types';

let db: MockDb;
beforeEach(() => {
  db = createSeed(new Date());
});

describe('backend simulé — scénarios du cahier des charges', () => {
  it('1. transaction normale exécutée et compte débité', () => {
    const before = db.accounts.find((a) => a.user_id === DEMO_CLIENT_ID && a.currency === 'USD')?.balance;
    const r = runScenario(db, 'normal');
    const tx = db.transactions.find((t) => t.id === r.transaction_id);
    expect(tx?.status).toBe('EXECUTED');
    const after = db.accounts.find((a) => a.user_id === DEMO_CLIENT_ID && a.currency === 'USD')?.balance;
    expect(Number(before) - Number(after)).toBe(150);
  });

  it('2. transaction suspecte : aucun débit, vérification demandée', () => {
    const r = runScenario(db, 'suspicious');
    const tx = db.transactions.find((t) => t.id === r.transaction_id);
    expect(tx?.status).toBe('PENDING_VERIFICATION');
    expect(db.verifications.some((v) => v.transaction_id === tx?.id && v.status === 'PENDING')).toBe(true);
    expect(db.accounts.find((a) => a.user_id === DEMO_CLIENT_ID && a.currency === 'USD')?.balance).toBe(
      '15000.00',
    );
  });

  it('3. force brute : source limitée sans bloquer le compte de la victime', () => {
    runScenario(db, 'brute-force');
    expect(db.rate_limits.some((r) => r.ip_address === '45.155.204.77')).toBe(true);
    expect(db.accounts.filter((a) => a.user_id === DEMO_CLIENT_ID).every((a) => a.status === 'ACTIVE')).toBe(
      true,
    );
  });

  it('5. défense adaptative : échec puis alternative vérifiée', () => {
    const r = runScenario(db, 'adaptive');
    const actions = db.actions.filter((a) => a.incident_id === r.incident_id);
    expect(actions.find((a) => a.action_type === 'REVOKE_SESSION')?.status).toBe('FAILED');
    expect(actions.find((a) => a.action_type === 'REVOKE_ALL_SESSIONS')?.status).toBe('SUCCESS');
    expect(db.sessions.filter((s) => s.user_id === 'USR-PKABONGO' && s.status === 'ACTIVE')).toHaveLength(0);
  });

  it('6. attaque combinée : rejet, session révoquée, compte restreint', () => {
    const r = runScenario(db, 'combined');
    const tx = db.transactions.find((t) => t.id === r.transaction_id);
    expect(tx?.status).toBe('REJECTED');
    expect(db.incidents.find((i) => i.id === r.incident_id)?.incident_type).toBe('COMBINED_ATTACK');
    expect(db.accounts.find((a) => a.id === tx?.account_id)?.status).toBe('RESTRICTED');
  });

  it('7. contestation : fraude confirmée, transaction rejetée', () => {
    const r = runScenario(db, 'contest');
    const tx = db.transactions.find((t) => t.id === r.transaction_id);
    expect(tx?.status).toBe('REJECTED');
    expect(tx?.fraud_confirmed).toBe(true);
  });

  it('idempotence : la même clé ne crée qu’une seule transaction', () => {
    const { user, session } = login(db, 'gmbuyi', 'RawSecure#2026', 'DEV-PHONE-GM');
    const input = {
      account_id: 'ACC-GMBUYI-USD',
      beneficiary_id: 'BEN-GMBUYI-JMUKENDI',
      merchant: null,
      amount: '50.00',
      currency: 'USD' as const,
      description: null,
      type: 'TRANSFER' as const,
      idempotency_key: 'K-1',
    };
    const a = createTransaction(db, user, session, input);
    const b = createTransaction(db, user, session, input);
    expect(a.id).toBe(b.id);
    expect(db.transactions.filter((t) => t.idempotency_key === 'K-1')).toHaveLength(1);
  });

  it('moteur IA indisponible : PENDING_ANALYSIS et aucun débit', () => {
    db.ai_available = false;
    const { user, session } = login(db, 'gmbuyi', 'RawSecure#2026', 'DEV-PHONE-GM');
    const tx = createTransaction(db, user, session, {
      account_id: 'ACC-GMBUYI-USD',
      beneficiary_id: 'BEN-GMBUYI-JMUKENDI',
      merchant: null,
      amount: '50.00',
      currency: 'USD',
      description: null,
      type: 'TRANSFER',
      idempotency_key: 'K-2',
    });
    expect(tx.status).toBe('PENDING_ANALYSIS');
    expect(db.accounts.find((a) => a.id === 'ACC-GMBUYI-USD')?.balance).toBe('15000.00');
  });
});

describe('backend simulé — échange de carte SIM (contexte RDC)', () => {
  it('8. bloque le fraudeur malgré une IP locale et relie le virement à l’alerte SIM', () => {
    const r = runScenario(db, 'sim-swap');
    const tx = db.transactions.find((t) => t.id === r.transaction_id);
    expect(tx?.status).not.toBe('EXECUTED');
    expect(tx?.ai_reason).toMatch(/carte SIM changée récemment/);
    // L'alerte SIM ouvre un incident, requalifié en attaque combinée quand le virement y est corrélé.
    const simEvent = db.events.find((e) => e.event_type === 'SIM_SWAP');
    const incident = db.incidents.find((i) => i.id === simEvent?.incident_id);
    expect(incident?.user_id).toBe(DEMO_CLIENT_ID);
    expect(tx?.incident_id).toBe(incident?.id);
    expect(db.accounts.find((a) => a.user_id === DEMO_CLIENT_ID && a.currency === 'USD')?.balance).toBe(
      '15000.00',
    );
  });

  it('marque la cliente comme ayant changé de SIM, sans toucher aux autres clients', () => {
    runScenario(db, 'sim-swap');
    const users = db.users.filter((u) => u.sim_changed_at);
    expect(users.map((u) => u.id)).toEqual([DEMO_CLIENT_ID]);
  });
});
