import { z } from 'zod';

/** Seul module autorisé à lire import.meta.env. */
const boolish = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const EnvSchema = z.object({
  VITE_API_BASE_URL: z.string().url().optional(),
  VITE_USE_MOCKS: boolish,
  VITE_DEMO_MODE: boolish,
  VITE_API_TIMEOUT_MS: z.coerce.number().int().positive().optional(),
});

const parsed = EnvSchema.safeParse(import.meta.env);
if (!parsed.success) {
  // Configuration invalide : on échoue tôt avec un message explicite.
  throw new Error(`Configuration invalide (.env) : ${parsed.error.message}`);
}

const useMocks = parsed.data.VITE_USE_MOCKS;
if (!useMocks && !parsed.data.VITE_API_BASE_URL) {
  throw new Error('VITE_API_BASE_URL est obligatoire lorsque VITE_USE_MOCKS=false');
}

export const env = Object.freeze({
  apiBaseUrl: parsed.data.VITE_API_BASE_URL ?? '',
  useMocks,
  demoMode: parsed.data.VITE_DEMO_MODE,
  apiTimeoutMs: parsed.data.VITE_API_TIMEOUT_MS ?? 150000,
});

export type Env = typeof env;
