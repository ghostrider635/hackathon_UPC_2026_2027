import { create } from 'zustand';
import type { User } from '../domain/entities/user';

export type LogoutReason = 'UNAUTHORIZED' | 'SESSION_REVOKED' | 'SESSION_EXPIRED' | 'LOGOUT';

interface SessionState {
  user: User | null;
  status: 'unknown' | 'authenticated' | 'anonymous';
  logoutReason: LogoutReason | null;
  signIn: (user: User) => void;
  signOut: (reason: LogoutReason) => void;
  markAnonymous: () => void;
}

/** État de session UI (le jeton lui-même reste dans l'infrastructure). */
export const useSessionStore = create<SessionState>((set) => ({
  user: null,
  status: 'unknown',
  logoutReason: null,
  signIn: (user) => set({ user, status: 'authenticated', logoutReason: null }),
  signOut: (reason) =>
    set((s) => ({
      user: null,
      status: 'anonymous',
      logoutReason: s.status === 'authenticated' || reason === 'LOGOUT' ? reason : s.logoutReason,
    })),
  markAnonymous: () => set({ user: null, status: 'anonymous' }),
}));

export const LOGOUT_MESSAGES: Record<LogoutReason, string> = {
  UNAUTHORIZED: 'Veuillez vous reconnecter pour continuer.',
  SESSION_REVOKED:
    'Votre session a été révoquée par mesure de sécurité. Reconnectez-vous ; si vous n’êtes pas à l’origine de cette activité, contactez votre conseiller.',
  SESSION_EXPIRED: 'Votre session a expiré. Reconnectez-vous.',
  LOGOUT: 'Vous êtes déconnecté. À bientôt sur RawSecure.',
};
