import { describe, expect, it } from 'vitest';
import { explainReason, explainReasons } from './ai-reasons';

describe('explainReasons', () => {
  it('traduit les codes du moteur IA séparés par des points-virgules', () => {
    expect(explainReasons('MONTANT_ELEVE; NOUVEAU_BENEFICIAIRE')).toEqual([
      { code: 'MONTANT_ELEVE', text: 'Montant élevé par rapport aux opérations habituelles' },
      {
        code: 'NOUVEAU_BENEFICIAIRE',
        text: 'Bénéficiaire ajouté il y a peu : c’est le schéma typique d’un compte piraté',
      },
    ]);
  });

  it('conserve le texte libre et le découpe sur « · »', () => {
    expect(explainReasons('montant inhabituel · Contrôle bancaire : solde insuffisant')).toEqual([
      { code: null, text: 'Montant inhabituel' },
      { code: null, text: 'Contrôle bancaire : solde insuffisant' },
    ]);
  });

  it('ignore les valeurs techniques vides comme « NONE »', () => {
    expect(explainReasons('NONE')).toEqual([]);
    expect(explainReasons(null)).toEqual([]);
    expect(explainReasons(' ; ')).toEqual([]);
  });

  it('rend lisible un code inconnu au lieu de l’afficher brut', () => {
    expect(explainReason('GEO_VELOCITY_IMPOSSIBLE')).toEqual({
      code: null,
      text: 'Geo velocity impossible',
    });
  });

  it('supprime les doublons', () => {
    expect(explainReasons('MONTANT_ELEVE; MONTANT_ELEVE')).toHaveLength(1);
  });
});
