/**
 * Unique module qui manipule le jeton de session.
 * sessionStorage : le jeton disparaît à la fermeture de l'onglet ; il n'est jamais journalisé.
 * La révocation reste effective côté serveur (le jeton n'a aucune valeur seul).
 */
import { randomUuid } from '@/core/domain';
const TOKEN_KEY = 'rawsecure.session';
const DEVICE_KEY = 'rawsecure.device';

function safeStorage(kind: 'session' | 'local'): Storage | null {
  try {
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

let memoryToken: string | null = null;

export const tokenStore = {
  get(): string | null {
    return safeStorage('session')?.getItem(TOKEN_KEY) ?? memoryToken;
  },
  set(token: string): void {
    memoryToken = token;
    safeStorage('session')?.setItem(TOKEN_KEY, token);
  },
  clear(): void {
    memoryToken = null;
    safeStorage('session')?.removeItem(TOKEN_KEY);
  },
};

/** Identifiant d'appareil stable (non secret) transmis au backend pour la détection de nouvel appareil. */
export function getDeviceId(): string {
  const storage = safeStorage('local');
  const existing = storage?.getItem(DEVICE_KEY);
  if (existing) return existing;
  const id = `DEV-${randomUuid().slice(0, 8).toUpperCase()}`;
  storage?.setItem(DEVICE_KEY, id);
  return id;
}

export function newIdempotencyKey(prefix = 'WEB'): string {
  return `${prefix}-${randomUuid()}`;
}
