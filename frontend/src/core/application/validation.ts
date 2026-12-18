/**
 * Briques Zod partagées : chaque champ est d'abord NETTOYÉ (transform), puis VALIDÉ (pipe).
 * Les formulaires et les DTO les réutilisent pour garantir les mêmes règles partout.
 */
import { z } from 'zod';
import { containsMarkup, sanitizeLine, sanitizeMultiline, stripInvisible } from '@/core/domain';

const NO_MARKUP = 'Balises et code interdits';

interface TextOptions {
  min?: number;
  max: number;
  /** Message si le champ est vide alors que min > 0. */
  required?: string;
  pattern?: RegExp;
  patternMessage?: string;
}

function build(
  clean: (raw: string) => string,
  { min = 0, max, required, pattern, patternMessage }: TextOptions,
) {
  let inner = z.string().max(max, `${max} caractères maximum`);
  if (min > 0) inner = inner.min(min, required ?? `${min} caractères minimum`);
  const checked = inner.refine((v) => !containsMarkup(v), NO_MARKUP);
  const piped = z.string().transform(clean).pipe(checked);
  return pattern
    ? piped.refine((v) => v === '' || pattern.test(v), patternMessage ?? 'Caractères non autorisés')
    : piped;
}

/** Texte sur une ligne (nom, libellé, recherche…). */
export const zLine = (o: TextOptions) => build(sanitizeLine, o);

/** Texte libre multiligne (motif, commentaire). */
export const zMultiline = (o: TextOptions) => build(sanitizeMultiline, o);

/** Identifiant de connexion : pas d'espaces, jeu de caractères restreint. */
export const zUsername = (required = 'Identifiant requis') =>
  z
    .string()
    .transform((v) => sanitizeLine(v).replace(/\s/g, ''))
    .pipe(
      z
        .string()
        .min(3, required)
        .max(80, '80 caractères maximum')
        .regex(/^[A-Za-z0-9._@-]+$/, 'Caractères autorisés : lettres, chiffres, . _ @ -'),
    );

/** E-mail normalisé en minuscules. */
export const zEmail = () =>
  z
    .string()
    .transform((v) => sanitizeLine(v).toLowerCase())
    .pipe(z.string().min(1, 'Adresse e-mail requise').max(150).email('Adresse e-mail invalide'));

/** Nom de personne : lettres (accents inclus), espaces, apostrophes, tirets. */
export const zPersonName = () =>
  zLine({
    min: 3,
    max: 150,
    required: 'Nom complet requis',
    pattern: /^[\p{L}\p{M}'’ -]+$/u,
    patternMessage: 'Lettres, espaces, apostrophes et tirets uniquement',
  });

/**
 * Mot de passe : JAMAIS transformé (un espace ou un caractère spécial fait partie du secret),
 * seulement borné et débarrassé des caractères de contrôle invisibles (refus, pas suppression).
 */
export const zPassword = (required = 'Mot de passe requis') =>
  z
    .string()
    .min(1, required)
    .max(128, '128 caractères maximum')
    .refine((v) => stripInvisible(v) === v, 'Caractères invisibles non autorisés');

/** Identifiant technique choisi dans une liste (compte, bénéficiaire) : refuse toute valeur forgée. */
export const zId = (required: string) =>
  z
    .string()
    .trim()
    .min(1, required)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/, required);

/** Chaîne reçue de l'API et affichée : on retire les caractères invisibles (usurpation visuelle). */
export const zDisplayText = () => z.string().transform(stripInvisible);
