import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { UserRole } from '@/core/domain';
import { Logo } from '@/core/presentation';
import { homePathFor } from '../../domain/entities/user';
import { useSessionBootstrap } from '../../application/hooks/useAuth';
import { useSessionStore } from '../../application/session.store';

export function SessionGate({ children }: { children: ReactNode }) {
  useSessionBootstrap();
  const status = useSessionStore((s) => s.status);
  if (status === 'unknown') {
    return (
      <div
        className="flex min-h-screen flex-col items-center justify-center gap-4"
        role="status"
        aria-label="Chargement de la session"
      >
        <Logo />
        <Loader2 className="h-5 w-5 animate-spin text-accent" aria-hidden />
      </div>
    );
  }
  return <>{children}</>;
}

/** Garde de route par rôle : client ou administrateur. */
export function ProtectedRoute({ role, children }: { role: UserRole; children: ReactNode }) {
  const user = useSessionStore((s) => s.user);
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.role !== role) return <Navigate to={homePathFor(user.role)} replace />;
  return <>{children}</>;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const user = useSessionStore((s) => s.user);
  if (user) return <Navigate to={homePathFor(user.role)} replace />;
  return <>{children}</>;
}
