import {
  Activity,
  ArrowLeftRight,
  Bot,
  Home,
  LayoutDashboard,
  LogOut,
  Radar,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { env } from '@/core/infrastructure/env';
import { ErrorBoundary, Logo, SkeletonRows, ThemeToggle, cn } from '@/core/presentation';
import { useAIHealth, healthLevel } from '@/features/admin-dashboard';
import { initials, useCurrentUser, useLogout } from '@/features/auth';
import { DemoPanel } from '@/features/demo-panel';
import { AIStatusBanner, NotificationBell, SimSwapBanner } from '@/features/security-center';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  end?: boolean;
}

const CLIENT_NAV: NavItem[] = [
  { to: '/app', label: 'Accueil', icon: Home, end: true },
  { to: '/app/transfer', label: 'Virement', icon: ArrowLeftRight },
  { to: '/app/history', label: 'Historique', icon: ReceiptText },
  { to: '/app/beneficiaries', label: 'Bénéficiaires', icon: Users },
  { to: '/app/security', label: 'Sécurité', icon: ShieldCheck },
  { to: '/app/profile', label: 'Profil', icon: UserRound },
];
const CLIENT_MOBILE = CLIENT_NAV.filter((n) => n.to !== '/app/beneficiaries');

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/admin/transactions', label: 'Transactions', icon: Wallet },
  { to: '/admin/incidents', label: 'Incidents', icon: ShieldAlert },
  { to: '/admin/actions', label: 'Actions des agents', icon: Bot },
  { to: '/admin/resilience', label: 'Cyber-résilience', icon: Radar },
];

function UserChip() {
  const user = useCurrentUser();
  const logout = useLogout();
  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-right text-xs sm:block">
        <span className="block font-medium text-fg">{user?.fullName}</span>
        <span className="text-muted">{user?.role === 'ADMIN' ? 'Administrateur' : 'Client'}</span>
      </span>
      <span
        className="flex h-9 w-9 items-center justify-center rounded-full bg-gold text-xs font-bold text-on-gold"
        aria-hidden
      >
        {user ? initials(user.fullName) : ''}
      </span>
      <button
        onClick={() => void logout()}
        className="rounded-xl p-2 text-muted transition-colors hover:bg-ink-800 hover:text-accent"
        aria-label="Se déconnecter"
      >
        <LogOut className="h-5 w-5" />
      </button>
    </div>
  );
}

function Page() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<SkeletonRows />}>
        <Outlet />
      </Suspense>
    </ErrorBoundary>
  );
}

const linkCls = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors duration-150',
    isActive ? 'bg-gold font-semibold text-on-gold' : 'text-muted hover:bg-ink-800 hover:text-fg',
  );

/** Espace client : mobile-first, barre de navigation basse. */
export function ClientLayout() {
  return (
    <div className="min-h-screen pb-20 lg:pb-0">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-gold focus:px-3 focus:py-2 focus:text-on-gold"
      >
        Aller au contenu
      </a>
      <header className="sticky top-0 z-30 border-b border-ink-700 bg-ink-950/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Navigation principale" className="hidden items-center gap-1 lg:flex">
            {CLIENT_NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={linkCls}>
                <Icon className="h-4 w-4" aria-hidden /> {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <NotificationBell to="/app/security" />
            <UserChip />
          </div>
        </div>
        <AIStatusBanner />
        <SimSwapBanner />
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <Page />
      </main>
      <nav
        aria-label="Navigation mobile"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-ink-700 bg-ink-950/95 backdrop-blur lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {CLIENT_MOBILE.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center gap-1 py-2.5 text-[11px] transition-colors',
                    isActive ? 'text-accent' : 'text-muted',
                  )
                }
              >
                <Icon className="h-5 w-5" aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {env.demoMode && <DemoPanel isAdmin={false} />}
    </div>
  );
}

function AIDot() {
  const q = useAIHealth();
  const level = q.data ? healthLevel(q.data) : 'unknown';
  const cls = { up: 'bg-success', degraded: 'bg-warning', down: 'bg-danger', unknown: 'bg-muted' }[level];
  const label = {
    up: 'IA opérationnelle',
    degraded: 'IA dégradée',
    down: 'IA indisponible',
    unknown: 'IA : statut inconnu',
  }[level];
  return (
    <span
      className="hidden items-center gap-2 rounded-full border border-ink-700 px-3 py-1 text-xs text-muted sm:flex"
      role="status"
    >
      <Activity className="h-3.5 w-3.5 text-accent" aria-hidden />
      <span className={cn('h-2 w-2 animate-pulse-dot rounded-full', cls)} aria-hidden />
      {label}
    </span>
  );
}

/** Espace administrateur : desktop-first, barre latérale. */
export function AdminLayout() {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="hidden border-r border-ink-700 bg-ink-900 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="flex h-16 items-center border-b border-ink-700 px-5">
          <Logo />
        </div>
        <nav aria-label="Navigation administrateur" className="flex-1 space-y-1 p-3">
          {ADMIN_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkCls}>
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </NavLink>
          ))}
        </nav>
        <p className="border-t border-ink-700 p-4 text-[11px] leading-relaxed text-muted">
          Centre de supervision de la cyber-résilience · données de démonstration
        </p>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-ink-700 bg-ink-950/90 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="lg:hidden">
              <Logo compact />
            </div>
            <p className="hidden text-sm text-muted lg:block">Supervision de la sécurité</p>
            <div className="flex items-center gap-3">
              <AIDot />
              <ThemeToggle />
              <UserChip />
            </div>
          </div>
          <nav
            aria-label="Navigation administrateur mobile"
            className="flex gap-1 overflow-x-auto border-t border-ink-700 px-3 py-2 lg:hidden"
          >
            {ADMIN_NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={(p) => cn(linkCls(p), 'whitespace-nowrap')}>
                <Icon className="h-4 w-4" aria-hidden /> {label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main id="main" className="px-4 py-6 sm:px-6">
          <Page />
        </main>
      </div>
      {env.demoMode && <DemoPanel isAdmin />}
    </div>
  );
}
