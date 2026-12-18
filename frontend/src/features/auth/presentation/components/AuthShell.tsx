import { Lock, ShieldCheck, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo, ThemeToggle } from '@/core/presentation';

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-ink-700 bg-ink-900 p-12 lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-gold/10 blur-3xl"
          aria-hidden
        />
        <Logo className="relative text-[2.4rem]" />
        <div className="relative max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
            Cyber-résilience bancaire
          </p>
          <h1 className="mt-4 text-4xl font-bold leading-tight">
            Votre banque, défendue en continu par des <span className="text-accent">agents intelligents</span>
            .
          </h1>
          <ul className="mt-8 space-y-4 text-sm text-fg/80">
            {[
              { icon: Zap, text: 'Chaque opération analysée avant tout débit' },
              { icon: ShieldCheck, text: 'Détection de fraude et d’intrusion en temps réel' },
              { icon: Lock, text: 'Vous gardez la main : confirmation ou contestation' },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <span className="rounded-lg border border-gold/30 bg-gold/10 p-2 text-accent">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted">Prototype de démonstration — aucune donnée bancaire réelle.</p>
      </aside>
      <main className="relative flex items-center justify-center px-5 py-10">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
