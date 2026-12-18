import { z } from 'zod';
import { zId, zLine, zMultiline } from '@/core/application/validation';
import { moneyFromDecimal, type Currency, type Money } from '@/core/domain';

const AMOUNT_RE = /^\d{1,12}([.,]\d{1,2})?$/;

export function normalizeAmount(raw: string): string {
  return raw.replace(/[\s\u202f\u00a0]/g, '').replace(',', '.');
}

export function parseAmount(raw: string, currency: Currency): Money {
  return moneyFromDecimal(normalizeAmount(raw), currency);
}

const amountField = z
  .string()
  .trim()
  .min(1, 'Montant requis')
  .refine((v) => AMOUNT_RE.test(normalizeAmount(v)), 'Montant invalide (2 décimales maximum)')
  .refine((v) => Number(normalizeAmount(v)) > 0, 'Le montant doit être supérieur à zéro');

export const transferSchema = z.object({
  accountId: zId('Choisissez le compte à débiter'),
  beneficiaryId: zId('Choisissez un bénéficiaire'),
  amount: amountField,
  description: zLine({ max: 140 }).optional(),
});
export type TransferFormValues = z.infer<typeof transferSchema>;

export const paymentSchema = z.object({
  accountId: zId('Choisissez le compte à débiter'),
  merchant: zLine({
    min: 2,
    max: 150,
    required: 'Indiquez le bénéficiaire du paiement',
    pattern: /^[\p{L}\p{M}0-9 '’&.,()–-]+$/u,
  }),
  reference: zLine({
    max: 60,
    pattern: /^[A-Za-z0-9 /_-]*$/,
    patternMessage: 'Lettres, chiffres, / _ - uniquement',
  }).optional(),
  amount: amountField,
});
export type PaymentFormValues = z.infer<typeof paymentSchema>;

/** Intervention administrative : motif obligatoire, journalisé côté serveur. */
export const interventionSchema = z.object({
  reason: zMultiline({ min: 5, max: 300, required: 'Indiquez un motif (5 caractères minimum)' }),
});

/** Recherche dans l'historique : nettoyée et bornée avant d'être envoyée au backend. */
export const searchSchema = zLine({ max: 80 });
