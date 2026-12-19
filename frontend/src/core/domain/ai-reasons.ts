/**
 * Traduction des motifs renvoyés par les agents IA en explications lisibles par un client.
 *
 * Le moteur IA renvoie des codes (« MONTANT_ELEVE; NOUVEAU_BENEFICIAIRE ») ou du texte libre
 * (« montant inhabituel · … »). Un code connu devient une phrase claire ; un code inconnu est rendu
 * lisible tel quel ; un texte libre est conservé (il reste affiché comme donnée non fiable).
 */
export interface ReasonExplanation {
  /** Code d'origine lorsqu'il s'agit d'un code connu, sinon null. */
  readonly code: string | null;
  readonly text: string;
}

const KNOWN_REASONS: Readonly<Record<string, string>> = {
  MONTANT_TRES_ELEVE: 'Montant très élevé, hors des habitudes de ce client',
  MONTANT_ELEVE: 'Montant élevé par rapport aux opérations habituelles',
  NOUVEAU_BENEFICIAIRE: 'Bénéficiaire ajouté il y a peu : c’est le schéma typique d’un compte piraté',
  VELOCITE_ELEVEE: 'Rafale d’opérations en très peu de temps',
  VIDAGE_DE_COMPTE: 'L’opération viderait la quasi-totalité du compte',
  ECHECS_CONNEXION_RECENTS: 'Plusieurs échecs de connexion récents sur ce compte',
  COMPTE_SOUS_SURVEILLANCE: 'Compte déjà placé sous surveillance renforcée',
  CHANGEMENT_SIM_RECENT:
    'Carte SIM changée récemment : technique classique pour détourner les codes de confirmation',
  NOUVEL_APPAREIL: 'Opération lancée depuis un appareil jamais vu',
  IP_ETRANGERE: 'Connexion depuis une localisation inhabituelle',
  AUCUN_SIGNAL: 'Aucun signal de risque détecté',
};

/** Valeurs techniques vides que le backend peut renvoyer : rien à montrer. */
const EMPTY_VALUES = new Set(['NONE', 'NULL', 'N/A', '-', '—']);

const CODE = /^[A-Z][A-Z0-9_]*$/;
const SEPARATORS = /\s·\s|\s\|\s|;/;

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function explainReason(raw: string): ReasonExplanation | null {
  const part = raw.trim();
  if (!part || EMPTY_VALUES.has(part.toUpperCase())) return null;
  if (CODE.test(part)) {
    const known = KNOWN_REASONS[part];
    if (known) return { code: part, text: known };
    return { code: null, text: capitalize(part.toLowerCase().replace(/_+/g, ' ')) };
  }
  return { code: null, text: capitalize(part) };
}

/** Découpe un motif composé et explique chaque élément, sans doublon. */
export function explainReasons(aiReason: string | null | undefined): ReasonExplanation[] {
  if (!aiReason) return [];
  const seen = new Set<string>();
  const out: ReasonExplanation[] = [];
  for (const part of aiReason.split(SEPARATORS)) {
    const e = explainReason(part);
    if (e && !seen.has(e.text)) {
      seen.add(e.text);
      out.push(e);
    }
  }
  return out;
}
