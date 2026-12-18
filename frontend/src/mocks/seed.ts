import type {
  AccountRec,
  ActionRec,
  BeneficiaryRec,
  Cur,
  DecisionRec,
  EventRec,
  IncidentRec,
  MockDb,
  NotificationRec,
  SessionRec,
  TxRec,
  UserRec,
} from './types';

/** Données fictives réalistes (RDC, USD/CDF). Aucune donnée bancaire réelle. */
export const DEMO_CREDENTIALS = {
  client: { username: 'gmbuyi', password: 'RawSecure#2026' },
  admin: { username: 'admin', password: 'Admin#2026' },
} as const;

export const DEMO_CLIENT_ID = 'USR-GMBUYI';
export const SECOND_CLIENT_ID = 'USR-PKABONGO';
export const BROWSER_IP = '41.243.12.7';

// Générateur pseudo-aléatoire déterministe (mulberry32) : même jeu de données à chaque réinitialisation.
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (d: Date) => d.toISOString();
const minutesAgo = (now: Date, m: number) => new Date(now.getTime() - m * 60_000);

interface ClientSeed {
  id: string;
  name: string;
  username: string;
  city: string;
  accounts: { cur: Cur; balance: number }[];
}

const CLIENTS: ClientSeed[] = [
  {
    id: DEMO_CLIENT_ID,
    name: 'Grâce Mbuyi',
    username: 'gmbuyi',
    city: 'Kinshasa',
    accounts: [
      { cur: 'USD', balance: 15_000 },
      { cur: 'CDF', balance: 4_250_000 },
    ],
  },
  {
    id: SECOND_CLIENT_ID,
    name: 'Patrick Kabongo',
    username: 'pkabongo',
    city: 'Lubumbashi',
    accounts: [{ cur: 'USD', balance: 8_200 }],
  },
  {
    id: 'USR-JMUKENDI',
    name: 'Jonathan Mukendi',
    username: 'jmukendi',
    city: 'Kinshasa',
    accounts: [{ cur: 'USD', balance: 3_450 }],
  },
  {
    id: 'USR-EKASONGO',
    name: 'Esther Kasongo',
    username: 'ekasongo',
    city: 'Goma',
    accounts: [
      { cur: 'USD', balance: 2_180 },
      { cur: 'CDF', balance: 1_800_000 },
    ],
  },
  {
    id: 'USR-DLUKUSA',
    name: 'Daniel Lukusa',
    username: 'dlukusa',
    city: 'Mbuji-Mayi',
    accounts: [{ cur: 'CDF', balance: 9_600_000 }],
  },
  {
    id: 'USR-RNSIMBA',
    name: 'Ruth Nsimba',
    username: 'rnsimba',
    city: 'Matadi',
    accounts: [{ cur: 'USD', balance: 5_720 }],
  },
  {
    id: 'USR-FMWAMBA',
    name: 'Fiston Mwamba',
    username: 'fmwamba',
    city: 'Kisangani',
    accounts: [{ cur: 'USD', balance: 940 }],
  },
  {
    id: 'USR-NMBALA',
    name: 'Nadège Mbala',
    username: 'nmbala',
    city: 'Kinshasa',
    accounts: [{ cur: 'USD', balance: 12_300 }],
  },
  {
    id: 'USR-HKALALA',
    name: 'Héritier Kalala',
    username: 'hkalala',
    city: 'Bukavu',
    accounts: [{ cur: 'CDF', balance: 6_100_000 }],
  },
  {
    id: 'USR-DNGALULA',
    name: 'Divine Ngalula',
    username: 'dngalula',
    city: 'Kolwezi',
    accounts: [{ cur: 'USD', balance: 21_050 }],
  },
];

const MERCHANTS = [
  'SNEL – facture électricité',
  'REGIDESO – facture eau',
  'Supermarché Kin Plaza',
  'Pharmacie du Boulevard',
  'Université de Kinshasa – frais académiques',
  'Station Total Gombe',
  'Hôtel Le Fleuve – Matadi',
];

export function createSeed(now: Date = new Date()): MockDb {
  const rand = rng(2026);
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)] as T;

  const users: UserRec[] = [
    {
      id: 'USR-ADMIN01',
      full_name: 'Christelle Ilunga',
      email: 'c.ilunga@rawsecure.demo',
      username: 'admin',
      password: DEMO_CREDENTIALS.admin.password,
      role: 'ADMIN',
      status: 'ACTIVE',
      country: 'RD Congo',
      city: 'Kinshasa',
      phone: '+243 81 000 0001',
      created_at: iso(minutesAgo(now, 60 * 24 * 200)),
    },
  ];
  const accounts: AccountRec[] = [];
  CLIENTS.forEach((c, i) => {
    users.push({
      id: c.id,
      full_name: c.name,
      email: `${c.username}@mail.demo`,
      username: c.username,
      password: c.id === DEMO_CLIENT_ID ? DEMO_CREDENTIALS.client.password : 'Client#2026',
      role: 'CLIENT',
      status: 'ACTIVE',
      country: 'RD Congo',
      city: c.city,
      phone: `+243 8${(i % 3) + 1} ${String(4000000 + i * 1371).slice(0, 3)} ${String(1000 + i * 77)}`,
      created_at: iso(minutesAgo(now, 60 * 24 * (120 - i * 7))),
    });
    c.accounts.forEach((a, j) => {
      accounts.push({
        id: `ACC-${c.username.toUpperCase()}-${a.cur}`,
        user_id: c.id,
        account_number: `RS-CD-${String(1000 + i).padStart(4, '0')}-${String(523400 + i * 131 + j * 7).padStart(6, '0')}-${a.cur}`,
        label: a.cur === 'USD' ? 'Compte courant USD' : 'Compte épargne CDF',
        balance: a.balance.toFixed(2),
        currency: a.cur,
        status: 'ACTIVE',
        risk_level: 'LOW',
        updated_at: iso(minutesAgo(now, 90)),
      });
    });
  });

  const accountOf = (userId: string, cur: Cur) =>
    accounts.find((a) => a.user_id === userId && a.currency === cur);
  const beneficiaries: BeneficiaryRec[] = [];
  const addBen = (userId: string, targetUser: string, cur: Cur, alias: string, daysAgo: number) => {
    const acc = accountOf(targetUser, cur);
    if (!acc) return;
    beneficiaries.push({
      id: `BEN-${userId.slice(4)}-${targetUser.slice(4)}`,
      user_id: userId,
      beneficiary_account_id: acc.id,
      alias,
      status: 'ACTIVE',
      created_at: iso(minutesAgo(now, daysAgo * 1440)),
    });
  };
  addBen(DEMO_CLIENT_ID, 'USR-JMUKENDI', 'USD', 'Jonathan Mukendi', 90);
  addBen(DEMO_CLIENT_ID, 'USR-EKASONGO', 'USD', 'Esther Kasongo (famille)', 60);
  addBen(DEMO_CLIENT_ID, 'USR-RNSIMBA', 'USD', 'Ruth Nsimba', 45);
  addBen(DEMO_CLIENT_ID, 'USR-EKASONGO', 'CDF', 'Esther Kasongo (CDF)', 30);
  addBen(SECOND_CLIENT_ID, 'USR-NMBALA', 'USD', 'Nadège Mbala', 50);
  addBen('USR-NMBALA', 'USR-DNGALULA', 'USD', 'Divine Ngalula', 40);
  addBen('USR-DLUKUSA', 'USR-HKALALA', 'CDF', 'Héritier Kalala', 40);

  // Historique sur 14 jours.
  const transactions: TxRec[] = [];
  let n = 0;
  for (const acc of accounts) {
    const count = acc.user_id === DEMO_CLIENT_ID ? 14 : 6 + Math.floor(rand() * 6);
    for (let k = 0; k < count; k++) {
      const minutes = Math.floor(rand() * 14 * 1440) + 120;
      const ben = beneficiaries.find(
        (b) =>
          b.user_id === acc.user_id &&
          accounts.find((x) => x.id === b.beneficiary_account_id)?.currency === acc.currency,
      );
      const isTransfer = ben !== undefined && rand() < 0.45;
      const base = acc.currency === 'USD' ? 20 + rand() * 380 : 25_000 + rand() * 600_000;
      const r = rand();
      const status: TxRec['status'] = r < 0.86 ? 'EXECUTED' : r < 0.93 ? 'SUSPENDED' : 'REJECTED';
      const risk: TxRec['risk_level'] =
        status === 'EXECUTED'
          ? rand() < 0.85
            ? 'LOW'
            : 'MEDIUM'
          : status === 'SUSPENDED'
            ? 'HIGH'
            : 'CRITICAL';
      const benAcc = ben ? accounts.find((x) => x.id === ben.beneficiary_account_id) : undefined;
      const created = iso(minutesAgo(now, minutes));
      transactions.push({
        id: `TX-H${String(++n).padStart(5, '0')}`,
        account_id: acc.id,
        beneficiary_id: isTransfer && ben ? ben.id : null,
        session_id: null,
        counterparty: isTransfer && ben ? `${ben.alias} · ${benAcc?.account_number ?? ''}` : pick(MERCHANTS),
        description: isTransfer
          ? pick(['Loyer', 'Frais scolaires', 'Soutien famille', 'Remboursement', 'Fournitures'])
          : null,
        amount: (status === 'EXECUTED' ? base : base * 12).toFixed(2),
        currency: acc.currency,
        transaction_type: isTransfer ? 'TRANSFER' : 'PAYMENT',
        channel: pick(['WEB', 'MOBILE', 'MOBILE', 'AGENCE'] as const),
        status,
        risk_level: risk,
        ai_decision: status === 'EXECUTED' ? 'ALLOW' : status === 'SUSPENDED' ? 'SUSPEND' : 'REJECT',
        ai_reason:
          status === 'EXECUTED'
            ? 'Comportement conforme à l’historique du client'
            : status === 'SUSPENDED'
              ? 'Montant inhabituel pour ce client'
              : 'Montant très élevé et bénéficiaire inconnu',
        idempotency_key: `SEED-${n}`,
        incident_id: null,
        fraud_confirmed: status === 'REJECTED' && rand() < 0.6,
        created_at: created,
        updated_at: created,
      });
    }
  }
  transactions.sort((a, b) => b.created_at.localeCompare(a.created_at));

  // Incidents historiques (résolus / contenus) avec actions et décisions des agents.
  const incidents: IncidentRec[] = [];
  const actions: ActionRec[] = [];
  const decisions: DecisionRec[] = [];
  const events: EventRec[] = [];
  const histIncident = (
    id: string,
    type: string,
    sev: IncidentRec['severity'],
    status: IncidentRec['status'],
    userId: string,
    ago: number,
    reason: string,
    acts: [string, string, string][],
    threat: string | null,
    ip: string,
  ) => {
    incidents.push({
      id,
      user_id: userId,
      transaction_id: null,
      session_id: null,
      incident_type: type,
      severity: sev,
      status,
      ai_reason: reason,
      created_at: iso(minutesAgo(now, ago)),
      resolved_at: status === 'RESOLVED' ? iso(minutesAgo(now, ago - 40)) : null,
    });
    events.push({
      id: `EVT-${id}`,
      user_id: userId,
      session_id: null,
      incident_id: id,
      event_type:
        type === 'BRUTE_FORCE'
          ? 'BRUTE_FORCE_SUSPECTED'
          : type === 'SQL_INJECTION'
            ? 'SQL_INJECTION_SUSPECTED'
            : 'SESSION_ANOMALY',
      ip_address: ip,
      device_id: 'DEV-UNKNOWN',
      country: ip.startsWith('45.') ? 'Russie' : 'Pays-Bas (Tor)',
      details: reason,
      severity: sev,
      created_at: iso(minutesAgo(now, ago + 1)),
    });
    decisions.push({
      id: `DEC-${id}`,
      created_at: iso(minutesAgo(now, ago)),
      agent: 'cyber_agent',
      incident_id: id,
      subject_type: 'SECURITY_EVENT',
      subject_id: `EVT-${id}`,
      decision: 'CONTAIN',
      threat_type: threat,
      risk_level: sev,
      reason,
      recommended_actions: acts.map((a) => a[0]),
    });
    acts.forEach(([type_, targetType, targetId], i) => {
      actions.push({
        id: `ACT-${id}-${i}`,
        incident_id: id,
        agent_name: 'response_agent',
        action_type: type_,
        target_type: targetType,
        target_id: targetId,
        reason,
        status: 'SUCCESS',
        verified: true,
        message: 'Mesure appliquée et vérifiée',
        error_code: null,
        target_state: null,
        idempotency_key: `${id}-${type_}-${targetId}`,
        created_at: iso(minutesAgo(now, ago - 1)),
        verified_at: iso(minutesAgo(now, ago - 1)),
      });
    });
  };
  histIncident(
    'INC-H0001',
    'BRUTE_FORCE',
    'CRITICAL',
    'RESOLVED',
    'USR-NMBALA',
    60 * 30,
    'Nombre anormal de tentatives de connexion',
    [
      ['RATE_LIMIT_SOURCE', 'IP', '45.155.204.11'],
      ['NOTIFY_CLIENT', 'USER', 'USR-NMBALA'],
      ['NOTIFY_ADMIN', 'INCIDENT', 'INC-H0001'],
    ],
    'BRUTE_FORCE',
    '45.155.204.11',
  );
  histIncident(
    'INC-H0002',
    'SQL_INJECTION',
    'HIGH',
    'RESOLVED',
    'USR-DLUKUSA',
    60 * 52,
    'Entrée malveillante détectée sur le formulaire de connexion',
    [
      ['RATE_LIMIT_SOURCE', 'IP', '185.220.101.4'],
      ['NOTIFY_ADMIN', 'INCIDENT', 'INC-H0002'],
    ],
    'SQL_INJECTION',
    '185.220.101.4',
  );
  histIncident(
    'INC-H0003',
    'SESSION_HIJACK',
    'HIGH',
    'CONTAINED',
    'USR-DNGALULA',
    60 * 76,
    'Session utilisée depuis un pays inhabituel',
    [
      ['REVOKE_SESSION', 'SESSION', 'SES-H0003'],
      ['MONITOR_ACCOUNT', 'ACCOUNT', 'ACC-DNGALULA-USD'],
    ],
    'SESSION_HIJACK',
    '103.21.244.9',
  );

  // Connexions historiques du client de démonstration.
  const sessions: SessionRec[] = [
    {
      id: 'SES-H0001',
      user_id: DEMO_CLIENT_ID,
      token: 'seed-expired-1',
      ip_address: BROWSER_IP,
      device_id: 'DEV-PHONE-GM',
      device_label: 'Chrome · Android',
      country: 'RD Congo',
      status: 'EXPIRED',
      created_at: iso(minutesAgo(now, 2 * 1440)),
      expires_at: iso(minutesAgo(now, 2 * 1440 - 60)),
      revoked_at: null,
    },
    {
      id: 'SES-H0002',
      user_id: DEMO_CLIENT_ID,
      token: 'seed-mobile-active',
      ip_address: '41.243.30.18',
      device_id: 'DEV-PHONE-GM',
      device_label: 'Application mobile · Android',
      country: 'RD Congo',
      status: 'ACTIVE',
      created_at: iso(minutesAgo(now, 50)),
      expires_at: iso(minutesAgo(now, -600)),
      revoked_at: null,
    },
  ];
  ['LOGIN_SUCCESS', 'LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGIN_SUCCESS'].forEach((t, i) => {
    events.push({
      id: `EVT-L${i}`,
      user_id: DEMO_CLIENT_ID,
      session_id: null,
      incident_id: null,
      event_type: t,
      ip_address: BROWSER_IP,
      device_id: 'DEV-PHONE-GM',
      country: 'RD Congo',
      details: 'Connexion depuis l’application mobile',
      severity: 'LOW',
      created_at: iso(minutesAgo(now, 1440 * (i + 1))),
    });
  });

  const notifications: NotificationRec[] = [
    {
      id: 'NOT-S1',
      user_id: DEMO_CLIENT_ID,
      title: 'Bienvenue sur RawSecure',
      message: 'Votre espace est protégé par une défense intelligente multi-agents.',
      type: 'INFO',
      is_read: true,
      created_at: iso(minutesAgo(now, 1440 * 3)),
    },
    {
      id: 'NOT-S2',
      user_id: DEMO_CLIENT_ID,
      title: 'Nouvelle connexion',
      message: 'Connexion depuis l’application mobile (Kinshasa).',
      type: 'SECURITY',
      is_read: false,
      created_at: iso(minutesAgo(now, 50)),
    },
  ];

  return {
    version: 1,
    users,
    accounts,
    beneficiaries,
    transactions,
    sessions,
    notifications,
    verifications: [],
    incidents,
    actions,
    events,
    decisions,
    rate_limits: [],
    ai_available: true,
    fail_next: [],
    seq: 1,
  };
}
