export const SCENARIO_IDS = [
  'normal',
  'suspicious',
  'brute-force',
  'sql-injection',
  'adaptive',
  'combined',
  'contest',
  'sim-swap',
] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];

export interface Scenario {
  readonly id: ScenarioId;
  readonly number: number;
  readonly title: string;
  readonly description: string;
  readonly expected: string;
}

export interface ScenarioStep {
  readonly label: string;
  readonly status: 'done' | 'info' | 'warning';
}

export interface ScenarioResult {
  readonly scenarioId: ScenarioId;
  readonly steps: readonly ScenarioStep[];
  readonly incidentId: string | null;
  readonly transactionId: string | null;
}

/** Les 7 scénarios du cahier des charges (section 12), plus l'échange de carte SIM (contexte RDC). */
export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'normal',
    number: 1,
    title: 'Transaction normale',
    description: 'Virement habituel de 150 USD vers un bénéficiaire connu.',
    expected: 'ALLOW → contrôles bancaires → EXECUTED',
  },
  {
    id: 'suspicious',
    number: 2,
    title: 'Transaction suspecte',
    description: '8 500 USD vers un bénéficiaire ajouté à l’instant.',
    expected: 'SUSPEND → vérification demandée au client',
  },
  {
    id: 'brute-force',
    number: 3,
    title: 'Force brute',
    description: '15 échecs de connexion depuis une IP étrangère.',
    expected: 'CONTAIN → limitation de la source, sans bloquer la victime',
  },
  {
    id: 'sql-injection',
    number: 4,
    title: 'Injection SQL',
    description: 'Charge malveillante sur le formulaire de connexion.',
    expected: 'Rejet par validation + événement transmis au cyber_agent',
  },
  {
    id: 'adaptive',
    number: 5,
    title: 'Défense adaptative',
    description: 'La révocation de session échoue (simulé).',
    expected: 'FAILED → stratégie alternative → SUCCESS vérifié',
  },
  {
    id: 'combined',
    number: 6,
    title: 'Attaque combinée',
    description: 'Nouvel appareil à l’étranger puis gros virement.',
    expected: 'Corrélation cyber + fraude → défense coordonnée',
  },
  {
    id: 'contest',
    number: 7,
    title: 'Contestation client',
    description: 'Le client conteste une opération via son application.',
    expected: 'DENIED → session d’origine révoquée, compte surveillé',
  },
  {
    id: 'sim-swap',
    number: 8,
    title: 'Échange de carte SIM',
    description: 'Un fraudeur obtient un duplicata de la SIM puis vide le compte.',
    expected: 'SIM_SWAP → alerte client + virement bloqué malgré une IP locale',
  },
];
