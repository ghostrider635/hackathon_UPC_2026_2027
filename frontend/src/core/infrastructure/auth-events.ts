import type { AppErrorKind } from '@/core/domain';

/** Bus minimal : l'infrastructure signale une perte de session, le composition root réagit. */
export type AuthFailureReason = Extract<AppErrorKind, 'UNAUTHORIZED' | 'SESSION_REVOKED' | 'SESSION_EXPIRED'>;
type Listener = (reason: AuthFailureReason) => void;

const listeners = new Set<Listener>();

export const authEvents = {
  onFailure(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  emitFailure(reason: AuthFailureReason): void {
    listeners.forEach((l) => l(reason));
  },
};
