import { z } from 'zod';

/** Seul module autorisé à lire import.meta.env. */
const boolish = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const EnvSchema = z.object({
  VITE_API_BASE_URL: z.union([z.literal(''), z.string().url()]).optional(),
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
// Empty base URL uses the browser origin and the Vite /api proxy.

export const env = Object.freeze({
  apiBaseUrl: parsed.data.VITE_API_BASE_URL ?? '',
  useMocks,
  demoMode: parsed.data.VITE_DEMO_MODE,
  apiTimeoutMs: parsed.data.VITE_API_TIMEOUT_MS ?? 150000,
});

export type Env = typeof env;
