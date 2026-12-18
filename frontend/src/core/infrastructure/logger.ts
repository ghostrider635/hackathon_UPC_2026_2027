/* eslint-disable no-console */
/** Journalisation frontend : jamais de jeton, mot de passe ni donnée de formulaire. */
const isDev = import.meta.env.DEV;

export const logger = {
  debug: (msg: string, meta?: Record<string, unknown>) =>
    isDev && console.debug(`[RawSecure] ${msg}`, meta ?? ''),
  info: (msg: string, meta?: Record<string, unknown>) =>
    isDev && console.info(`[RawSecure] ${msg}`, meta ?? ''),
  warn: (msg: string, meta?: Record<string, unknown>) => console.warn(`[RawSecure] ${msg}`, meta ?? ''),
  error: (msg: string, meta?: Record<string, unknown>) => console.error(`[RawSecure] ${msg}`, meta ?? ''),
};
