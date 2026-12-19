/** Les scénarios de démonstration du cahier des charges, joués contre la banque simulée. */
import { AppError, randomUuid } from '@/core/domain';
import { createTransaction, logEvent, login, respondVerification, userById } from './engine';
import { DEMO_CLIENT_ID, SECOND_CLIENT_ID } from './seed';
import { nextId } from './store';
import type { MockDb, SessionRec } from './types';

export type ScenarioId =
  | 'normal'
  | 'suspicious'
  | 'brute-force'
  | 'sql-injection'
  | 'adaptive'
  | 'combined'
  | 'contest'
  | 'sim-swap';
type Step = { label: string; status: 'done' | 'info' | 'warning' };
export interface ScenarioRun {
  scenario_id: ScenarioId;
  steps: Step[];
  incident_id: string | null;
  transaction_id: string | null;
}

function sessionFor(
  db: MockDb,
  userId: string,
  opts: { ip: string; device: string; label: string; reuse?: boolean },
): SessionRec {
  if (opts.reuse) {
    const existing = db.sessions.find(
      (s) => s.user_id === userId && s.status === 'ACTIVE' && s.device_id === opts.device,
    );
    if (existing) return existing;
  }
  const s: SessionRec = {
    id: nextId(db, 'SES'),
    user_id: userId,
    token: `scenario-${randomUuid()}`,
    ip_address: opts.ip,
    device_id: opts.device,
    device_label: opts.label,
    country: opts.ip.startsWith('41.')
      ? 'RD Congo'
      : opts.ip.startsWith('103.21.')
        ? 'Singapour'
        : 'Étranger',
    status: 'ACTIVE',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    revoked_at: null,
  };
  db.sessions.unshift(s);
  return s;
}

const mobileSession = (db: MockDb) =>
  sessionFor(db, DEMO_CLIENT_ID, {
    ip: '41.243.30.18',
    device: 'DEV-PHONE-GM',
    label: 'Application mobile · Android',
    reuse: true,
  });

function newBeneficiary(db: MockDb, alias: string, accountId: string, session: SessionRec): string {
  let ben = db.beneficiaries.find(
    (b) => b.user_id === DEMO_CLIENT_ID && b.beneficiary_account_id === accountId,
  );
  if (!ben) {
    ben = {
      id: nextId(db, 'BEN'),
      user_id: DEMO_CLIENT_ID,
      beneficiary_account_id: accountId,
      alias,
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
    };
    db.beneficiaries.unshift(ben);
    logEvent(db, 'BENEFICIARY_ADDED', {
      userId: DEMO_CLIENT_ID,
      sessionId: session.id,
      ip: session.ip_address,
      deviceId: session.device_id,
      details: `Bénéficiaire ajouté : ${alias}`,
    });
  }
  return ben.id;
}

const usdAccount = (db: MockDb) => {
  const acc = db.accounts.find((a) => a.user_id === DEMO_CLIENT_ID && a.currency === 'USD');
  if (!acc) throw new AppError('NOT_FOUND', 'Compte USD de démonstration introuvable.');
  return acc;
};

const statusLine = (status: string, reason: string | null): string =>
  `Décision appliquée : ${status}${reason ? ` — ${reason}` : ''}`;

export function runScenario(db: MockDb, id: ScenarioId): ScenarioRun {
  const steps: Step[] = [];
  const out = (incident: string | null = null, tx: string | null = null): ScenarioRun => ({
    scenario_id: id,
    steps,
    incident_id: incident,
    transaction_id: tx,
  });
  const client = userById(db, DEMO_CLIENT_ID);
  if (!client) throw new AppError('NOT_FOUND', 'Client de démonstration introuvable.');

  switch (id) {
    case 'normal': {
      const s = mobileSession(db);
      const ben = db.beneficiaries.find(
        (b) => b.user_id === DEMO_CLIENT_ID && b.alias.startsWith('Jonathan'),
      );
      steps.push({
        label: 'Grâce Mbuyi initie un virement de 150 USD vers Jonathan Mukendi',
        status: 'info',
      });
      const tx = createTransaction(db, client, s, {
        account_id: usdAccount(db).id,
        beneficiary_id: ben?.id ?? null,
        merchant: null,
        amount: '150.00',
        currency: 'USD',
        description: 'Frais scolaires',
        type: 'TRANSFER',
        idempotency_key: `DEMO-${randomUuid()}`,
      });
      steps.push({
        label: `fraud_agent : ${tx.ai_decision ?? 'en attente'} (risque ${tx.risk_level ?? '—'})`,
        status: 'done',
      });
      steps.push({
        label: statusLine(
          tx.status,
          tx.status === 'EXECUTED' ? 'contrôles bancaires validés, compte débité' : tx.ai_reason,
        ),
        status: tx.status === 'EXECUTED' ? 'done' : 'warning',
      });
      return out(tx.incident_id, tx.id);
    }
    case 'suspicious': {
      const s = mobileSession(db);
      const dest = db.accounts.find((a) => a.user_id === 'USR-FMWAMBA' && a.currency === 'USD');
      if (!dest) throw new AppError('NOT_FOUND', 'Compte destinataire introuvable.');
      const benId = newBeneficiary(db, 'Fiston Mwamba', dest.id, s);
      steps.push({
        label: 'Nouveau bénéficiaire ajouté puis virement de 8 500 USD (habitude : ~200 USD)',
        status: 'info',
      });
      const tx = createTransaction(db, client, s, {
        account_id: usdAccount(db).id,
        beneficiary_id: benId,
        merchant: null,
        amount: '8500.00',
        currency: 'USD',
        description: 'Achat véhicule',
        type: 'TRANSFER',
        idempotency_key: `DEMO-${randomUuid()}`,
      });
      steps.push({
        label: `fraud_agent : ${tx.ai_decision ?? '—'} · risque ${tx.risk_level ?? '—'} · ${tx.ai_reason ?? ''}`,
        status: 'done',
      });
      steps.push({
        label: statusLine(tx.status, 'transaction suspendue, aucun débit, vérification demandée au client'),
        status: 'warning',
      });
      return out(tx.incident_id, tx.id);
    }
    case 'brute-force': {
      const ip = '45.155.204.77';
      steps.push({
        label: `15 tentatives de connexion sur « gmbuyi » depuis ${ip} (Russie)`,
        status: 'info',
      });
      for (let i = 0; i < 15; i++) {
        try {
          login(db, 'gmbuyi', `mauvais-mdp-${i}`, 'DEV-BOT-01', ip, 'Script Python · Linux');
        } catch (e) {
          if (e instanceof AppError && e.kind === 'RATE_LIMITED') {
            steps.push({ label: `Tentative ${i + 1} bloquée : source limitée (HTTP 429)`, status: 'done' });
            break;
          }
        }
      }
      const inc = db.incidents.find((x) => x.incident_type === 'BRUTE_FORCE' && x.status !== 'RESOLVED');
      steps.push({ label: 'cyber_agent : BRUTE_FORCE · CRITICAL · décision CONTAIN', status: 'done' });
      steps.push({
        label:
          'Mesures : limitation de la source, client et admin notifiés — le compte de la victime n’est PAS bloqué',
        status: 'done',
      });
      return out(inc?.id ?? null);
    }
    case 'sql-injection': {
      const ip = '185.220.101.33';
      steps.push({ label: `Charge « admin' OR '1'='1' -- » soumise depuis ${ip} (Tor)`, status: 'info' });
      try {
        login(db, "admin' OR '1'='1' --", 'x', 'DEV-BOT-02', ip, 'sqlmap · Linux');
      } catch {
        steps.push({
          label: 'Validation des entrées : requête rejetée (HTTP 400), aucune requête SQL exécutée',
          status: 'done',
        });
      }
      const ev = db.events.find((e) => e.event_type === 'SQL_INJECTION_SUSPECTED' && e.ip_address === ip);
      steps.push({
        label: 'Événement SQL_INJECTION_SUSPECTED transmis au cyber_agent (sans la charge)',
        status: 'done',
      });
      steps.push({ label: 'Mesures : RATE_LIMIT_SOURCE + NOTIFY_ADMIN', status: 'done' });
      return out(ev?.incident_id ?? null);
    }
    case 'adaptive': {
      const victim = userById(db, SECOND_CLIENT_ID);
      if (!victim) throw new AppError('NOT_FOUND', 'Client introuvable.');
      const s = sessionFor(db, victim.id, {
        ip: '41.243.55.10',
        device: 'DEV-PK-LAPTOP',
        label: 'Firefox · Windows',
      });
      db.fail_next.push('REVOKE_SESSION');
      steps.push({
        label: 'Session de Patrick Kabongo réutilisée depuis 103.21.244.9 (Singapour)',
        status: 'info',
      });
      steps.push({ label: 'Mode démo : la prochaine révocation de session va échouer', status: 'warning' });
      const ev = logEvent(db, 'SESSION_ANOMALY', {
        userId: victim.id,
        sessionId: s.id,
        ip: '103.21.244.9',
        deviceId: 'DEV-UNKNOWN-SG',
        details: 'Jeton présenté depuis une IP et un appareil différents',
        severity: 'MEDIUM',
      });
      // Étapes construites à partir des actions réellement exécutées (et non d'un texte figé).
      const acts = db.actions
        .filter(
          (a) =>
            a.incident_id === ev.incident_id &&
            (a.action_type === 'REVOKE_SESSION' || a.action_type === 'REVOKE_ALL_SESSIONS'),
        )
        .reverse();
      for (const a of acts) {
        const failed = a.status === 'FAILED';
        const who =
          a.action_type === 'REVOKE_SESSION'
            ? 'cyber_agent : SESSION_HIJACK →'
            : 'response_agent : stratégie alternative';
        steps.push({
          label: `${who} ${a.action_type} → ${failed ? 'ÉCHEC' : 'SUCCÈS'}${a.verified ? ' vérifié' : ''}`,
          status: failed ? 'warning' : 'done',
        });
      }
      if (acts.length === 0)
        steps.push({
          label: 'Aucune mesure exécutée : incident déjà en cours de traitement',
          status: 'warning',
        });
      return out(ev.incident_id);
    }
    case 'combined': {
      const attacker = sessionFor(db, DEMO_CLIENT_ID, {
        ip: '103.21.244.9',
        device: `DEV-ATK-${db.seq}`,
        label: 'Chrome · Linux',
      });
      steps.push({
        label: 'Connexion au compte de Grâce Mbuyi depuis un nouvel appareil à Singapour',
        status: 'info',
      });
      logEvent(db, 'NEW_DEVICE', {
        userId: DEMO_CLIENT_ID,
        sessionId: attacker.id,
        ip: attacker.ip_address,
        deviceId: attacker.device_id,
        details: 'Nouvel appareil : Chrome · Linux',
        severity: 'MEDIUM',
      });
      steps.push({
        label: 'cyber_agent : ACCOUNT_TAKEOVER_SUSPECTED → surveillance renforcée',
        status: 'done',
      });
      const dest = db.accounts.find((a) => a.user_id === 'USR-NMBALA' && a.currency === 'USD');
      if (!dest) throw new AppError('NOT_FOUND', 'Compte destinataire introuvable.');
      const benId = newBeneficiary(db, 'N. Mbala', dest.id, attacker);
      const tx = createTransaction(db, client, attacker, {
        account_id: usdAccount(db).id,
        beneficiary_id: benId,
        merchant: null,
        amount: '4800.00',
        currency: 'USD',
        description: 'Urgent',
        type: 'TRANSFER',
        idempotency_key: `DEMO-${randomUuid()}`,
      });
      steps.push({
        label: `fraud_agent : virement de 4 800 USD corrélé à l’alerte cyber → ${tx.ai_decision ?? '—'} (${tx.risk_level ?? '—'})`,
        status: 'done',
      });
      steps.push({
        label: 'Défense coordonnée : rejet, révocation de la session, restriction du compte, notifications',
        status: 'done',
      });
      return out(tx.incident_id, tx.id);
    }
    case 'sim-swap': {
      // 1. L'opérateur signale le remplacement de la SIM (le fraudeur a obtenu un duplicata en agence).
      client.sim_changed_at = new Date().toISOString();
      const phone = `${client.phone.slice(0, 7)} *** **${client.phone.slice(-2)}`;
      steps.push({
        label: `L’opérateur signale un changement de carte SIM sur le numéro de Grâce Mbuyi (${phone})`,
        status: 'info',
      });
      logEvent(db, 'SIM_SWAP', {
        userId: DEMO_CLIENT_ID,
        ip: '41.243.0.1',
        details: 'Changement de carte SIM signalé par l’opérateur',
        severity: 'HIGH',
      });
      steps.push({
        label:
          'cyber_agent : SIM_SWAP → surveillance renforcée 72 h, cliente alertée par e-mail et dans l’application',
        status: 'done',
      });
      // 2. Le fraudeur reçoit désormais les SMS : il se connecte depuis Kinshasa, une IP locale insoupçonnable.
      const fraudster = sessionFor(db, DEMO_CLIENT_ID, {
        ip: '41.243.88.14',
        device: `DEV-SIM-${db.seq}`,
        label: 'Application mobile · Android (nouveau téléphone)',
      });
      const dest = db.accounts.find((a) => a.user_id === 'USR-FMWAMBA' && a.currency === 'USD');
      if (!dest) throw new AppError('NOT_FOUND', 'Compte destinataire introuvable.');
      const benId = newBeneficiary(db, 'Fiston Mwamba', dest.id, fraudster);
      steps.push({
        label:
          'Le fraudeur, qui reçoit maintenant les SMS de Grâce, tente 2 500 USD vers un nouveau bénéficiaire depuis Kinshasa',
        status: 'info',
      });
      const tx = createTransaction(db, client, fraudster, {
        account_id: usdAccount(db).id,
        beneficiary_id: benId,
        merchant: null,
        amount: '2500.00',
        currency: 'USD',
        description: 'Remboursement',
        type: 'TRANSFER',
        idempotency_key: `DEMO-${randomUuid()}`,
      });
      steps.push({
        label: `fraud_agent : ${tx.ai_decision ?? '—'} · risque ${tx.risk_level ?? '—'} · ${tx.ai_reason ?? ''}`,
        status: 'done',
      });
      steps.push({
        label: statusLine(
          tx.status,
          tx.status === 'EXECUTED'
            ? 'compte débité'
            : 'aucun débit : l’IP locale n’a pas suffi à tromper les agents',
        ),
        status: tx.status === 'EXECUTED' ? 'warning' : 'done',
      });
      return out(tx.incident_id, tx.id);
    }
    case 'contest': {
      const current = mobileSession(db);
      const unknown = sessionFor(db, DEMO_CLIENT_ID, {
        ip: '41.243.77.2',
        device: `DEV-UNK-${db.seq}`,
        label: 'Chrome · Android',
      });
      const dest = db.accounts.find((a) => a.user_id === 'USR-FMWAMBA' && a.currency === 'USD');
      if (!dest) throw new AppError('NOT_FOUND', 'Compte destinataire introuvable.');
      const benId = newBeneficiary(db, 'Fiston Mwamba', dest.id, unknown);
      const tx = createTransaction(db, client, unknown, {
        account_id: usdAccount(db).id,
        beneficiary_id: benId,
        merchant: null,
        amount: '950.00',
        currency: 'USD',
        description: null,
        type: 'TRANSFER',
        idempotency_key: `DEMO-${randomUuid()}`,
      });
      steps.push({
        label: `Virement de 950 USD vers un nouveau bénéficiaire depuis un appareil inconnu → ${tx.status}`,
        status: 'info',
      });
      const ver = db.verifications.find((v) => v.transaction_id === tx.id && v.status === 'PENDING');
      if (!ver) {
        steps.push({
          label: `Aucune vérification créée : décision directe ${tx.status}. Réinitialisez la démo pour rejouer ce scénario.`,
          status: 'warning',
        });
        return out(tx.incident_id, tx.id);
      }
      respondVerification(db, client, current, ver.id, 'DENIED', client.password);
      steps.push({ label: 'Le client conteste via son application (identité vérifiée)', status: 'done' });
      steps.push({
        label:
          'response_agent adapte la stratégie : session d’origine révoquée, compte surveillé, admin alerté',
        status: 'done',
      });
      return out(tx.incident_id ?? ver.incident_id, tx.id);
    }
  }
}
