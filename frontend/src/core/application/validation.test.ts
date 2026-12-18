import { describe, expect, it } from 'vitest';
import { containsMarkup, sanitizeLine, sanitizeMultiline, stripInvisible } from '@/core/domain';
import {
  zDisplayText,
  zEmail,
  zId,
  zLine,
  zMultiline,
  zPassword,
  zPersonName,
  zUsername,
} from './validation';

describe('nettoyage des chaînes', () => {
  it('retire caractères de contrôle, invisibles et contrôles bidirectionnels', () => {
    expect(stripInvisible('Gr\u00e2ce\u200B Mbu\u202Eyi\u0007')).toBe('Grâce Mbuyi');
  });
  it('fusionne les espaces et supprime les bords', () => {
    expect(sanitizeLine('  Frais\u00A0\u00A0 scolaires \t ')).toBe('Frais scolaires');
  });
  it('conserve au plus une ligne vide en multiligne', () => {
    expect(sanitizeMultiline('a  \r\n\r\n\r\n\r\n  b')).toBe('a\n\nb');
  });
  it('détecte le balisage sans faux positif sur le texte courant', () => {
    expect(containsMarkup('<script>alert(1)</script>')).toBe(true);
    expect(containsMarkup('<img src=x onerror=alert(1)>')).toBe(true);
    expect(containsMarkup('javascript:alert(1)')).toBe(true);
    expect(containsMarkup('Paiement selon condition = facture SNEL')).toBe(false);
    expect(containsMarkup('Frais scolaires de décembre')).toBe(false);
  });
});

describe('briques Zod', () => {
  it('zLine nettoie puis valide', () => {
    expect(zLine({ max: 140 }).parse('  Loyer   décembre ')).toBe('Loyer décembre');
    expect(zLine({ max: 140 }).safeParse('<b>x</b>').success).toBe(false);
    expect(zLine({ min: 2, max: 10 }).safeParse('\u200B a \u200B').success).toBe(false);
  });
  it('zMultiline borne la longueur après nettoyage', () => {
    const s = zMultiline({ min: 5, max: 20 });
    expect(s.safeParse('   ok   ').success).toBe(false);
    expect(s.parse('Fraude   confirmée')).toBe('Fraude confirmée');
  });
  it("zUsername retire les espaces et refuse l'injection SQL", () => {
    expect(zUsername().parse(' gmbuyi ')).toBe('gmbuyi');
    expect(zUsername().safeParse("admin' OR '1'='1' --").success).toBe(false);
  });
  it('zEmail normalise en minuscules', () => {
    expect(zEmail().parse('  G.Mbuyi@Example.CD ')).toBe('g.mbuyi@example.cd');
  });
  it('zPersonName accepte les noms congolais accentués et composés', () => {
    expect(zPersonName().parse('Nadège  Mbala-Kalala')).toBe('Nadège Mbala-Kalala');
    expect(zPersonName().safeParse('Robert"); DROP TABLE users;--').success).toBe(false);
  });
  it('zPassword ne modifie jamais le mot de passe', () => {
    expect(zPassword().parse('  Esp@ces Gardées  ')).toBe('  Esp@ces Gardées  ');
    expect(zPassword().safeParse('abc\u200Bdef').success).toBe(false);
    expect(zPassword().safeParse('').success).toBe(false);
  });
  it('zId refuse une valeur forgée', () => {
    expect(zId('requis').safeParse('ACC-GMBUYI-USD').success).toBe(true);
    expect(zId('requis').safeParse('ACC-1; DROP').success).toBe(false);
  });
  it('zDisplayText retire les invisibles des données API', () => {
    expect(zDisplayText().parse('Fiston\u202E Mwamba')).toBe('Fiston Mwamba');
  });
});
