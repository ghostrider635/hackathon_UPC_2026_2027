/**
 * Nettoyage des chaînes saisies ou reçues. Fonctions pures, sans dépendance.
 *
 * Ce nettoyage ne remplace pas les protections serveur (requêtes paramétrées, validation backend) :
 * il réduit la surface d'attaque côté navigateur et garantit des données propres et lisibles.
 */

// Caractères de contrôle C0/C1, sauf tabulation et retours à la ligne.
// eslint-disable-next-line no-control-regex -- c'est précisément le but : les retirer.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
// Caractères invisibles et de contrôle bidirectionnel (usurpation visuelle de type « Trojan Source »).
const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
// Espaces exotiques (insécable, fine, idéographique…) ramenés à une espace simple.
const ODD_SPACES = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;

/** Retire les caractères invisibles et de contrôle, sans toucher au reste (affichage des données API). */
export function stripInvisible(raw: string): string {
  return raw.normalize('NFC').replace(CONTROL, '').replace(INVISIBLE, '');
}

/** Texte sur une ligne : invisibles retirés, espaces fusionnées, bords supprimés. */
export function sanitizeLine(raw: string): string {
  return stripInvisible(raw).replace(ODD_SPACES, ' ').replace(/\s+/g, ' ').trim();
}

/** Texte multiligne : comme sanitizeLine, mais conserve au plus une ligne vide entre deux paragraphes. */
export function sanitizeMultiline(raw: string): string {
  return stripInvisible(raw)
    .replace(/\r\n?/g, '\n')
    .replace(ODD_SPACES, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Balises HTML/scripts : interdits dans tout champ texte (le frontend n'affiche jamais de HTML). */
export const MARKUP = /[<>]|javascript:|data:text\/html|\bon[a-z]+\s*=/i;

export function containsMarkup(value: string): boolean {
  return MARKUP.test(value);
}
